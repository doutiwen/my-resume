/**
 * 街区与地块渲染
 *
 * 这一层渲染的是"台地"：
 *   · 台面：街区多边形在台地高程上的水平面
 *   · 侧壁：从台面向下延伸到体块底部，形成挡土墙 / 填方边坡
 *   · 地块面：在台面之上 2cm，按地块逐块做轻微明暗变化，形成地块肌理
 *
 * 为什么地块面要单独渲染而不是靠贴图
 *   地块是后续建筑的落位依据，先在视觉上把"每块地"分开，
 *   可以直接看出细分是否合理（有没有被切成长条碎块）。
 *   同时它天然成为"用地性质配色"的载体：每个地块按 R/C/B/M/G 上色，
 *   整片城市在俯瞰时就能读出商业核心、居住片区、工业带与公园。
 *
 * 合批：台面 / 侧壁 / 地块面各合并成一个几何体，共 3 个 drawcall。
 */

import {
  Group,
  Mesh,
  BufferGeometry,
  BufferAttribute,
  MeshStandardNodeMaterial,
  Color,
  DoubleSide,
} from 'three/webgpu';
import {
  attribute,
  positionWorld,
  vec3,
  float,
  fract,
  min,
  fwidth,
  smoothstep as smoothstepNode,
} from 'three/tsl';
import { centroid } from '../generator/polygon.js';
import { LAND_USE_COLORS } from '../generator/landUse.js';

/**
 * 台地铺装节点（P10）
 *
 * 台面原先是一整块素色，近看就是一张米色塑料板 —— 因为整个台地上
 * 没有任何尺度参照，眼睛无法判断它有多大。
 * 加一层 4m 的铺装板缝之后，尺度感立刻出来了，而且这是真实广场、
 * 停车场地面本来就有的东西（混凝土分仓缝 / 铺砖缝）。
 *
 * 只加板缝不加贴图：2km 范围内铺地砖贴图必然重复，缝反而是最经济、
 * 最不容易出破绽的尺度线索。真实项目这里是铺装贴图 + 分格缝同图。
 */
function buildPavingColorNode(baseColor) {
  // THREE.Color 必须显式转成 vec3 节点才能参与节点运算（Color 上没有 .mul()）
  const base = vec3(baseColor.r, baseColor.g, baseColor.b);

  const CELL = 4;      // 分仓缝间距（米）
  const JOINT = 0.012; // 缝宽占一格的比例（4m × 0.012 ≈ 5cm）

  const fx = fract(positionWorld.x.div(float(CELL)));
  const fz = fract(positionWorld.z.div(float(CELL)));
  // 到最近一条缝的距离（单位：格）。0 在缝上，0.5 在板心
  const dx = min(fx, float(1).sub(fx));
  const dz = min(fz, float(1).sub(fz));
  const toJoint = min(dx, dz);

  const jointMask = smoothstepNode(float(JOINT), float(JOINT * 4), toJoint).oneMinus();

  // 远处缝线会闪成噪点，用像素足迹淡出（和窗格、标线同一套做法）
  const pixelSize = fwidth(positionWorld.x).add(fwidth(positionWorld.z));
  const fade = smoothstepNode(float(0.12), float(0.4), pixelSize).oneMinus();

  const darken = float(1).sub(jointMask.mul(fade).mul(float(0.3)));
  return base.mul(darken);
}

// 台面：偏灰的城市地面色。要和草地明显区分开，
// 否则台地与地形会糊成一片，看不出街区形态。
// 台面本身不承担用地信息 —— 用地性质由地块面表达
const PLATFORM_COLOR = '#8a8574';
// 侧壁：挡土墙的石材色，比台面暗一点
const WALL_COLOR = '#6a6357';
// 地块面兜底色（未标注用地性质时使用），比台面亮一点
const LOT_BASE_COLOR = new Color('#98917e');

// 用地性质 → 地块面色。色值来自生成层，和 HUD 图例共用同一份定义
const LOT_LAND_USE_COLORS = Object.fromEntries(
  Object.entries(LAND_USE_COLORS).map(([code, hex]) => [code, new Color(hex)])
);

/** 新建一个空缓冲 */
const createBucket = () => ({ positions: [], indices: [] });

/** 写入一个顶点，返回它在所属缓冲里的下标 */
function addVertex(bucket, x, y, z) {
  const index = bucket.positions.length / 3;
  bucket.positions.push(x, y, z);
  return index;
}

/** 把一个多边形按扇形三角化写入缓冲 */
function addPolygonFan(bucket, polygon, y) {
  if (!polygon || polygon.length < 3) return;

  const [cx, cz] = centroid(polygon);
  const center = addVertex(bucket, cx, y, cz);
  const ring = polygon.map((p) => addVertex(bucket, p[0], y, p[1]));

  for (let i = 0; i < ring.length; i++) {
    bucket.indices.push(center, ring[i], ring[(i + 1) % ring.length]);
  }
}

export class BlockMeshBuilder {
  constructor() {
    this.object3d = new Group();
    this.items = [];
  }

  /**
   * @param {object} city dataSource.generateTile() 的产物，需要 city.blocks 与 city.lots
   */
  build(city) {
    const blocks = city.blocks || [];
    const lots = city.lots || [];
    if (!blocks.length) return this.object3d;

    const platformBucket = createBucket();
    const wallBucket = createBucket();
    const lotBucket = createBucket();
    const lotColors = [];

    // 1. 台面 + 侧壁
    for (const block of blocks) {
      addPolygonFan(platformBucket, block.polygon, block.elevation);

      const ring = block.polygon;
      for (let i = 0; i < ring.length; i++) {
        const p0 = ring[i];
        const p1 = ring[(i + 1) % ring.length];

        // 侧壁四边形：上沿在台面，下沿在体块底部
        const a = addVertex(wallBucket, p0[0], block.elevation, p0[1]);
        const b = addVertex(wallBucket, p1[0], block.elevation, p1[1]);
        const c = addVertex(wallBucket, p1[0], block.bedrockBottom, p1[1]);
        const d = addVertex(wallBucket, p0[0], block.bedrockBottom, p0[1]);
        wallBucket.indices.push(a, b, c, a, c, d);
      }
    }

    // 2. 地块面：略高于台面 2cm，避免与台面共面闪烁
    for (const lot of lots) {
      // 用 id 末位字符做一个稳定的明暗偏移，形成地块拼块肌理。
      // 幅度给到 ±12%：太小在远景里完全看不出来，会像一整块地；
      // 它叠加在用地性质色之上，作用是"同一用途的地块也有新旧之差"
      const seedChar = lot.id.charCodeAt(lot.id.length - 1) % 7;
      const variation = 0.88 + (seedChar / 7) * 0.24;

      const baseColor = LOT_LAND_USE_COLORS[lot.landUse] || LOT_BASE_COLOR;

      const firstIndex = lotBucket.positions.length / 3;
      addPolygonFan(lotBucket, lot.polygon, lot.elevation + 0.02);

      const addedCount = lotBucket.positions.length / 3 - firstIndex;
      for (let i = 0; i < addedCount; i++) {
        lotColors.push(
          baseColor.r * variation,
          baseColor.g * variation,
          baseColor.b * variation
        );
      }
    }

    // 3. 生成 Mesh
    this.pushMesh(platformBucket, PLATFORM_COLOR, 'block-platform', false, null, true);
    this.pushMesh(wallBucket, WALL_COLOR, 'block-wall', false);
    this.pushMesh(lotBucket, null, 'block-lot', true, lotColors);

    return this.object3d;
  }

  /**
   * 把缓冲转成 Mesh 挂到 Group 上
   * @param {string|null} color 统一色；为 null 时使用顶点色
   * @param {boolean} useVertexColor 是否使用顶点色
   * @param {Array|null} colors 顶点色数组
   * @param {boolean} paving 是否叠加铺装板缝（只有台面需要）
   */
  pushMesh(bucket, color, name, useVertexColor, colors = null, paving = false) {
    if (bucket.indices.length === 0) return;

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(Float32Array.from(bucket.positions), 3));
    if (useVertexColor && colors) {
      geometry.setAttribute('color', new BufferAttribute(Float32Array.from(colors), 3));
    }
    geometry.setIndex(new BufferAttribute(Uint32Array.from(bucket.indices), 1));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();

    const materialParams = {
      roughness: 0.96,
      metalness: 0.01,
      // 台面与侧壁的绕序取决于地块朝向，统一双面避免局部空洞
      side: DoubleSide,
    };
    if (color) materialParams.color = new Color(color);

    const material = new MeshStandardNodeMaterial(materialParams);
    if (useVertexColor) {
      // 顶点色直接作为基础色，光照与阴影仍由 Node 材质自动接上
      material.colorNode = attribute('color', 'vec3');
    } else if (paving) {
      // 素色台面 + 世界坐标刻出来的 4m 铺装缝
      material.colorNode = buildPavingColorNode(new Color(color));
    }

    const mesh = new Mesh(geometry, material);
    mesh.name = name;
    mesh.receiveShadow = true;
    mesh.castShadow = false;

    this.object3d.add(mesh);
    this.items.push({ mesh, geometry, material });
  }

  dispose() {
    for (const item of this.items) {
      this.object3d.remove(item.mesh);
      item.geometry.dispose();
      item.material.dispose();
    }
    this.items = [];
  }
}
