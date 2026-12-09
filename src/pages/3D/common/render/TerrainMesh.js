/**
 * 地形渲染
 *
 * 把高度场转成单个 Mesh：单 drawcall、顶点色出图。
 * 贴图策略：主色靠顶点色 + 世界坐标噪声，不依赖贴图，
 * 这样 2km 范围不会有平铺重复感（后续只叠一张细节噪声）。
 *
 * WebGPU 说明：
 *   three/webgpu 下材质要用 Node 材质（MeshStandardNodeMaterial），
 *   顶点色不再靠 vertexColors 开关，而是把 'color' 顶点属性直接接到 colorNode 上。
 *   光照、阴影、色调映射仍由 Node 材质与渲染器统一处理。
 */

import {
  Group,
  Mesh,
  BufferGeometry,
  BufferAttribute,
  MeshStandardNodeMaterial,
  Color,
} from 'three/webgpu';
import {
  attribute,
  positionWorld,
  vec2,
  float,
  fract,
  floor,
  fwidth,
  mix,
  sin,
  cos,
  dot,
  smoothstep as smoothstepNode,
} from 'three/tsl';
import { valueNoise2D, smoothstep } from '../generator/noise.js';

/**
 * 地表颜色节点（P10）
 *
 * 问题
 *   地形是 512×512 顶点铺满 2km，也就是每 3.9m 才有一个顶点。
 *   只靠顶点色的话，近处的地面会被硬件插值成一片平滑渐变 ——
 *   看起来像喷枪画的水彩，完全没有地面的颗粒感。
 *   这不是颜色选错了，而是"着色频率"不够。
 *
 * 做法：两级细节，各自解决一个问题
 *   ① 大尺度色斑（~30m 周期）：用低频正弦，绝对不产生锯齿，
 *      专门打散"整片草地一个颜色"的观感，让远处也能看出地块变化。
 *   ② 细粒噪点（~0.8m 格）：用哈希出的离散色块，近处才有颗粒感。
 *      它必然会在远处闪烁，所以用 fwidth 估计一个像素覆盖多大面积，
 *      超过格子尺寸就把强度淡到 0 —— 和建筑窗格用的是同一个思路。
 *
 * 为什么不加贴图
 *   2km 范围要贴图就必须用巨大的、或者多层平铺的纹理，
 *   前者显存爆炸，后者有明显的重复图案（比没有纹理更假）。
 *   真实项目这里是 splat map + 多张可平铺的 PBR 材质，
 *   见方案里的"双轨"对照。
 */
function buildGroundColorNode() {
  const vertexColor = attribute('color', 'vec3');

  // 平面坐标，单位米
  const p = vec2(positionWorld.x, positionWorld.z);

  // ---- ① 大尺度色斑 ----
  const patch =
    sin(p.x.mul(0.031)).mul(cos(p.y.mul(0.027)))
      .add(sin(p.x.mul(0.0093).add(p.y.mul(0.0071))));
  // 幅度 ±7%，够打散均匀感，又不至于让草地看起来发霉
  const patchGain = float(1).add(patch.mul(0.035));

  // ---- ② 细粒噪点 ----
  const grainCell = floor(p.mul(1.2));
  const grainHash = fract(
    sin(dot(grainCell, vec2(12.9898, 78.233))).mul(float(43758.5453))
  );
  // 一个像素跨越多个格子时（远处）细粒只会闪，直接淡出
  const pixelSize = fwidth(positionWorld.x).add(fwidth(positionWorld.z));
  const grainFade = smoothstepNode(float(0.35), float(1.1), pixelSize).oneMinus();
  const grain = mix(float(0.5), grainHash, grainFade).sub(float(0.5)).mul(float(0.16));

  const gain = patchGain.add(grain);
  return vertexColor.mul(gain);
}


// 调色板。用十六进制构造 Color 时会自动从 sRGB 转到线性空间
const PALETTE = {
  grass: new Color('#5d7a3f'),
  grassDry: new Color('#8a8b52'),
  rock: new Color('#7a7163'),
  cliff: new Color('#564f47'),
  sand: new Color('#a89b82'),
  wet: new Color('#4f4a3f'),
};

const toArray = (c) => [c.r, c.g, c.b];

const C = {
  grass: toArray(PALETTE.grass),
  grassDry: toArray(PALETTE.grassDry),
  rock: toArray(PALETTE.rock),
  cliff: toArray(PALETTE.cliff),
  sand: toArray(PALETTE.sand),
  wet: toArray(PALETTE.wet),
};

/** 就地混合：out = lerp(out, target, t) */
function mixInto(out, target, t) {
  if (t <= 0) return;
  out[0] += (target[0] - out[0]) * t;
  out[1] += (target[1] - out[1]) * t;
  out[2] += (target[2] - out[2]) * t;
}

export class TerrainMesh {
  constructor() {
    this.object3d = new Group();
    this.mesh = null;
    this.geometry = null;
    this.material = null;
  }

  /**
   * @param {object} city dataSource.generateTile() 的产物
   */
  build(city) {
    const { terrain, riverField, rivers } = city;
    const { resolution, halfSize, spacing, heights } = terrain;
    const count = resolution * resolution;

    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);

    const river = rivers?.[0] || null;
    const waterSample = river?.waterLevel || null;
    const valleyWidth = river?.valleyWidth ?? 0;

    // 颜色噪声种子，用于低频斑块，避免大面积纯色
    const patchSeed = (city.tileSeed ^ 0x2f7d1b) >>> 0;

    const color = [0, 0, 0];

    for (let j = 0; j < resolution; j++) {
      const z = -halfSize + j * spacing;

      for (let i = 0; i < resolution; i++) {
        const x = -halfSize + i * spacing;
        const idx = j * resolution + i;
        const y = heights[idx];

        // 顶点位置
        positions[idx * 3] = x;
        positions[idx * 3 + 1] = y;
        positions[idx * 3 + 2] = z;

        // 坡度直接用网格邻居差分，比走双线性采样快得多
        const hL = heights[j * resolution + Math.max(i - 1, 0)];
        const hR = heights[j * resolution + Math.min(i + 1, resolution - 1)];
        const hD = heights[Math.max(j - 1, 0) * resolution + i];
        const hU = heights[Math.min(j + 1, resolution - 1) * resolution + i];
        const slope = Math.hypot(hR - hL, hU - hD) / (2 * spacing);

        // 基础草地：低频斑块让草地有干湿变化
        const patch = valueNoise2D(x * 0.0042, z * 0.0042, patchSeed);
        color[0] = C.grass[0] + (C.grassDry[0] - C.grass[0]) * patch;
        color[1] = C.grass[1] + (C.grassDry[1] - C.grass[1]) * patch;
        color[2] = C.grass[2] + (C.grassDry[2] - C.grass[2]) * patch;

        // 海拔越高越偏岩石
        mixInto(color, C.rock, smoothstep(55, 145, y));
        // 坡度越陡越偏崖壁色
        mixInto(color, C.cliff, smoothstep(0.5, 1.3, slope));

        // 河岸带：靠「高于水面的高度」分带，比按距离分带更符合实际
        if (riverField && waterSample && valleyWidth > 0) {
          const d = riverField.sampleDistance(x, z);

          // 收边范围必须以「河道 + 河岸」的实际宽度为准，而不是 valleyWidth。
          // valleyWidth 是开挖影响范围（数百米），拿它做湿带 mask 会把整片城区
          // 都染成河滩色；而且远离河道处的 sampleAlong/水位 已经没有意义，
          // 算出来的 above 会是错的，正好落进湿带阈值里。
          const channelLimit = river.halfWidth + river.bankWidth;
          const riverMask = 1 - smoothstep(channelLimit, channelLimit * 1.35, d);

          if (riverMask > 0) {
            const t = riverField.sampleAlong(x, z);
            const waterY = waterSample.sampleLevel(t);
            const above = y - waterY;

            // 湿带高度阈值必须收得很紧。
            // 谷地很缓，12m 的高差在横向会铺开几百米，整片城区都会变成土黄色；
            // 真实河岸的湿润带与砾石带只有几米高差。
            if (above < 6) {
              const band = (1 - smoothstep(1.0, 6.0, above)) * riverMask;
              mixInto(color, C.wet, band * 0.85);
              mixInto(color, C.sand, band * 0.45);
            }
          }
        }

        colors[idx * 3] = color[0];
        colors[idx * 3 + 1] = color[1];
        colors[idx * 3 + 2] = color[2];
      }
    }

    // 索引：每个格子两个三角形，按朝上的绕序
    const quadCount = (resolution - 1) * (resolution - 1);
    const indices = new Uint32Array(quadCount * 6);
    let k = 0;
    for (let j = 0; j < resolution - 1; j++) {
      for (let i = 0; i < resolution - 1; i++) {
        const a = j * resolution + i;
        const b = a + 1;
        const c = a + resolution;
        const d = c + 1;
        indices[k++] = a;
        indices[k++] = c;
        indices[k++] = b;
        indices[k++] = b;
        indices[k++] = c;
        indices[k++] = d;
      }
    }

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setAttribute('color', new BufferAttribute(colors, 3));
    geometry.setIndex(new BufferAttribute(indices, 1));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();

    const material = new MeshStandardNodeMaterial({
      roughness: 0.93,
      metalness: 0.02,
      dithering: true,
    });
    // 顶点色作为基础色，再叠一层片元级的细节噪声（P10）
    material.colorNode = buildGroundColorNode();

    const mesh = new Mesh(geometry, material);
    mesh.name = 'terrain';
    mesh.receiveShadow = true;
    // 山体需要投影，否则整个地形会缺少长阴影、立体感全失
    mesh.castShadow = true;

    this.geometry = geometry;
    this.material = material;
    this.mesh = mesh;
    this.object3d.add(mesh);

    return this.object3d;
  }

  dispose() {
    if (this.mesh) {
      this.object3d.remove(this.mesh);
      this.mesh = null;
    }
    if (this.geometry) {
      this.geometry.dispose();
      this.geometry = null;
    }
    if (this.material) {
      this.material.dispose();
      this.material = null;
    }
  }
}
