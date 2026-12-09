/**
 * 水面渲染（批次 1）
 * ============================================================================
 * 一、这条河的水是怎么来的
 *   水面本身没有任何外部数据，它由三样东西推导出来：
 *     1) 河道中心线    —— generator/hydrology.createRiver()
 *                         权宜：程序化"低频正弦 + 噪声"；真实：水系矢量（天地图 / OSM / 规划蓝线）
 *     2) 沿程水位曲线  —— generator/hydrology.buildWaterLevelProfile()
 *                         权宜：由地形采样后单调化推导；真实：水文站 / 常水位 / 设计洪水位
 *     3) 河床高程      —— data/terrainModifiers/riverCarving 挖出来的地形
 *                         真实 DEM 自带河谷，此时挂 noop，不挖
 *
 *   两条恒等式决定了整块水面的形态：
 *       水面高程 = 水位曲线(t)
 *       水深     = 水面高程 − 河床高程
 *
 *   只要 (1)(2)(3) 换了数据来源，本文件的几何构造与着色逻辑一行都不用改
 *   —— 这是"双轨原则"在水面这一层上的落点。
 *
 * 二、几何：为什么是一条"带子"而不是一张大平面
 *   河有纵向坡降。本项目水位从西侧约 82m 降到东侧约 1m，坡降约 4%。
 *   如果拿一个绝对水平的大平面去盖，上下游落差处必然出现两种破绽：
 *     · 上游段水面低于河岸 → 水面"掉"进河道里，岸上露出一圈空洞
 *     · 下游段水面高于河床 → 水面悬在半空，与河床之间出现可见缝隙
 *   所以沿中心线放样出一条带状 Mesh，每个横截面的顶点 y 取该处的水位值。
 *   视觉上水依然是"平"的（4% 的坡降肉眼几乎无法分辨），
 *   但几何上是连续贴合的，不会在任何位置露出接缝。
 *
 * 三、着色：让水面看起来像水的四件事（按贡献从大到小）
 *   ① 深浅渐变：浅处透出河床、深处隐没成暗色。靠顶点属性 aDepth 实现，
 *      生成期算好，运行时零成本。这是"像水"的最大贡献项。
 *   ② 菲涅尔  ：正视时透光、掠射时反射天空。
 *   ③ 镜面高光：太阳在水面碎开的亮带。
 *   ④ 岸线淡出：水深接近 0 时把 alpha 压到全透明，让水自然收进河岸。
 *
 * 四、WebGPU 下的实现方式
 *   本文件原先用原生 GLSL 的 ShaderMaterial，在 three/webgpu 下不生效，
 *   已改写为 TSL（Three Shading Language）节点图：
 *     · 片段逻辑用节点表达式组合，不再手写 main()
 *     · 顶点阶段的 positionWorld / normalWorld / cameraPosition 由 TSL 内建提供，
 *       不需要自己声明 varying
 *     · 材质用 MeshBasicNodeMaterial（不受光照影响，等价于原来手写的简化光照）
 *     · 色调映射与输出色彩空间由渲染器统一处理，不用再手写 tonemapping/colorspace 片段
 *   TSL 的好处是同一份节点图既能编译成 WGSL（WebGPU）也能编译成 GLSL（WebGL2 回退）。
 *
 * 五、已知不足（后续 P12 再处理，本批次刻意不做）
 *   · 没有实时平面反射（Reflector），只有固定水色 + 菲涅尔近似，
 *     所以"水面上映出城市"这件事目前是缺的
 *   · 波纹是静态的（世界坐标正弦），不会随时间流动
 *   · 没有折射 / 水下扭曲
 *   · 默认机位下镜面高光几乎打不出来：太阳方向与视线方向的半程向量
 *     与水面法线夹角偏大，pow(·, 96) 后衰减到接近 0
 *   这些是"看起来还不够水"的主要原因，属于设计缺口，不是参数没调对。
 *
 * 六、坐标与单位
 *   · 全部使用生成层的局部平面坐标，单位米，y 轴朝上
 *   · 世界范围由 city.halfSize 决定（当前 2km × 2km）
 * ============================================================================
 */

import {
  Group,
  Mesh,
  BufferGeometry,
  BufferAttribute,
  MeshBasicNodeMaterial,
  Color,
  Vector3,
  DoubleSide,
} from 'three/webgpu';
import {
  attribute,
  uniform,
  vec3,
  float,
  positionWorld,
  normalWorld,
  cameraPosition,
  normalize,
  dot,
  pow,
  clamp,
  mix,
  smoothstep,
  sin,
  cos,
  abs,
} from 'three/tsl';

export class WaterSurface {
  constructor() {
    // 用 Group 包一层：后续可能有多条河道（支流），统一挂在一个节点上便于整体增删
    this.object3d = new Group();
    // 记录所有水面 Mesh，dispose 时逐个释放几何与材质
    this.meshes = [];
  }

  /**
   * 构建水面材质（TSL 节点图）
   *
   * 对照关系（与旧版 GLSL 一一对应，调参时按这个顺序找）：
   *   uShallow      浅水色，不能太白，否则整条河会读成"灰白色带子"
   *   uDeep         深水色，不要压到近黑，ACES 色调映射下会糊成阴影、读不出"水"
   *   uSky          天空反射色，需与 Scene3D 的雾色/地平线色一致，否则水面会从雾里"跳"出来
   *   uSunColor     太阳高光色
   *   uSunDirection 由水面指向太阳的单位向量，必须与场景平行光方向一致
   *   uMaxDepth     深浅过渡的参考水深。设为 depth × 0.45，
   *                 让深色更早饱和，河心才能读出暗青而不是一片浅灰
   *
   * @param {object} river 河道参数（只用到 depth）
   */
  createMaterial(river) {
    const uShallow = uniform(new Color('#7fa9ac'));
    const uDeep = uniform(new Color('#123c4a'));
    const uSky = uniform(new Color('#cadbe8'));
    const uSunColor = uniform(new Color('#fff2dc'));
    // 与 Scene3D 里平行光位置一致的方向（由水面指向太阳）
    // Scene3D 的平行光在 (-720, 880, 620)，归一化后即下面的值。
    // 后续把光照做成可调时，这里应改为从光源实例读取。
    const uSunDirection = uniform(new Vector3(-0.556, 0.679, 0.479).normalize());
    const uMaxDepth = uniform(Math.max(1, river.depth * 0.45));

    // 顶点属性：该顶点处的水深（米），在 build() 里生成期算好
    const depth = attribute('aDepth', 'float');

    // ---- 1. 法线扰动 ----
    // 放样出来的水面法线是完全平坦的，直接拿来算高光会在整片水面上
    // 糊成一整块均匀亮斑，一眼看出是塑料板。
    // 这里用世界坐标的两组正弦叠加做静态起伏，把高光打碎成条带。
    // 必须用世界坐标而不是模型坐标，否则整个水面节点被平移后波纹会跟着走。
    const wobbleX = sin(positionWorld.x.mul(0.085).add(positionWorld.z.mul(0.052))).mul(0.06);
    const wobbleZ = cos(positionWorld.x.mul(0.061).sub(positionWorld.z.mul(0.079))).mul(0.06);
    const normal = normalize(normalWorld.add(vec3(wobbleX, 0, wobbleZ)));

    // ---- 2. 深浅渐变 ----
    // deepT 把"水深(米)"归一化到 0~1，再在两档水色之间插值。
    // 浅水 alpha 低，能看到下面的河床顶点色；深水 alpha 高，河床被遮住。
    const deepT = smoothstep(float(0), uMaxDepth, depth);
    const baseColor = mix(uShallow, uDeep, deepT);
    const baseAlpha = mix(float(0.28), float(0.94), deepT);

    // ---- 3. 岸线淡出 ----
    // 关键：必须在"还有 0.35m 水深"时就把 alpha 压到 0，而不是等到水深为 0。
    // 因为几何岸线处水面与地形几乎共面，深度测试会逐像素闪烁，
    // 表现为沿岸一条虚线。提前淡出后，共面区域已经是全透明的，不会参与混合。
    const shoreFade = smoothstep(float(0.35), float(2.2), depth);
    const alphaAfterShore = baseAlpha.mul(shoreFade);

    // ---- 4. 菲涅尔 ----
    // Schlick 近似的简化版：视线越掠射（ndv 越小）反射越强。
    // 系数 0.38 是刻意克制的：权重过大会把水色混成天空/雾色，
    // 结果整片水面和远处的雾地融为一体，完全看不出是水。
    const viewDir = normalize(cameraPosition.sub(positionWorld));
    const ndv = clamp(abs(dot(viewDir, normal)), float(0), float(1));
    const fresnel = pow(float(1).sub(ndv), float(5));
    const colorAfterFresnel = mix(baseColor, uSky, fresnel.mul(0.38));
    const alphaAfterFresnel = mix(alphaAfterShore, float(1), fresnel.mul(0.35));

    // ---- 5. 太阳镜面高光 ----
    // 用 Blinn-Phong 的半程向量形式：halfDir 越接近法线，高光越强。
    // 指数 96 让亮带很窄很碎，像阳光在微波上的反射；
    // 想让它更"油亮"就降到 32~48，想更"扎"就升到 128 以上。
    const halfDir = normalize(uSunDirection.add(viewDir));
    const specular = pow(clamp(dot(normal, halfDir), float(0), float(1)), float(96));
    const finalColor = colorAfterFresnel.add(uSunColor.mul(specular).mul(1.4));
    const finalAlpha = mix(alphaAfterFresnel, float(1), specular);

    const material = new MeshBasicNodeMaterial({
      // 半透明水面：不写深度，避免挡住水下的河床；双面渲染，
      // 因为水面带在弯道处局部可能反向，单面会在这些位置漏出空洞
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
    });

    // 颜色与不透明度分别接到节点输入上
    material.colorNode = finalColor;
    material.opacityNode = finalAlpha;

    return material;
  }

  /**
   * 由城市数据构建水面
   * @param {object} city dataSource.generateTile() 的产物
   * @param {Array}  city.rivers    河道数组，每条需带 centerline / halfWidth / bankWidth / depth / waterLevel
   * @param {object} city.terrain   已开挖后的地形，用于反查河床高程算水深
   * @returns {Group}
   */
  build(city) {
    const { rivers, terrain } = city;
    if (!rivers?.length) return this.object3d;

    // 水面带宽相对河床外扩的比例。
    // 之所以要外扩：河床半宽处仍有 2~3m 水深，如果水面刚好在河床边缘截断，
    // 会看到一条笔直的硬边。外扩到岸坡上之后，水深自然衰减到 0，
    // 由岸线淡出收边，边界就变成柔和的了。
    const edgeMargin = 0.55;

    for (const river of rivers) {
      // 没有水位就无法确定水面高程（真实数据路径下也可能暂时缺失），跳过
      if (!river.waterLevel) continue;

      const halfWidth = river.halfWidth + river.bankWidth * edgeMargin;
      const pts = river.centerline;
      const n = pts.length;

      // 每条横截面 2 个顶点（左 / 右），所以顶点数是 n * 2
      const positions = new Float32Array(n * 2 * 3);
      const uvs = new Float32Array(n * 2 * 2);
      // 自定义顶点属性：水深。着色器靠它做深浅渐变与岸线淡出
      const depths = new Float32Array(n * 2);
      // 每两段横截面之间 1 个四边形 = 2 个三角形 = 6 个索引
      const indices = new Uint32Array((n - 1) * 6);

      // 沿程累计距离，用于生成纵向 UV（P12 做流动波纹时要靠它）
      let travelled = 0;

      for (let i = 0; i < n; i++) {
        const p = pts[i];

        // 用相邻点求切线；首尾点退化时取自身与邻点，避免零向量
        const prev = pts[Math.max(i - 1, 0)];
        const next = pts[Math.min(i + 1, n - 1)];
        let tx = next[0] - prev[0];
        let tz = next[1] - prev[1];
        const len = Math.hypot(tx, tz) || 1;
        tx /= len;
        tz /= len;

        // 水平面内的法线：切线绕 y 轴旋转 90°，即 (x, z) → (-z, x)
        const nx = -tz;
        const nz = tx;

        // 该横截面处的水面高程。t 以顶点序号归一化，与距离场里的 along 口径一致
        const t = n > 1 ? i / (n - 1) : 0;
        const waterY = river.waterLevel.sampleLevel(t);

        if (i > 0) {
          travelled += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
        }

        // 左右两个顶点。side=0 取 +法线方向（左岸），side=1 取反方向（右岸）
        for (let side = 0; side < 2; side++) {
          const sign = side === 0 ? 1 : -1;
          const vx = p[0] + nx * halfWidth * sign;
          const vz = p[1] + nz * halfWidth * sign;

          const vi = i * 2 + side;
          positions[vi * 3] = vx;
          // 水面高程整条横截面一致：这一段水是平的，只有纵向才有坡降
          positions[vi * 3 + 1] = waterY;
          positions[vi * 3 + 2] = vz;

          // u 沿横向（0 左岸 / 1 右岸），v 沿里程。
          // 这种 UV 定义的好处是横向位置与水面宽度解耦，
          // P12 做波纹和岸边泡沫时不用随河宽改参数。
          uvs[vi * 2] = side;
          uvs[vi * 2 + 1] = travelled / 40;

          // 水深 = 水面高程 − 河床高程。
          // 河岸上的顶点会算出负数，钳到 0 交给着色器做淡出。
          const bedY = terrain.sampleHeight(vx, vz);
          depths[vi] = Math.max(0, waterY - bedY);
        }
      }

      // 索引：每段两个三角形，绕序保证法线朝上
      //   a=左(i) b=右(i) c=左(i+1) d=右(i+1)
      //   (a,c,b) 与 (b,c,d) 的叉积均指向 +y
      let k = 0;
      for (let i = 0; i < n - 1; i++) {
        const a = i * 2;
        const b = a + 1;
        const c = a + 2;
        const d = a + 3;
        indices[k++] = a;
        indices[k++] = c;
        indices[k++] = b;
        indices[k++] = b;
        indices[k++] = c;
        indices[k++] = d;
      }

      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new BufferAttribute(positions, 3));
      geometry.setAttribute('uv', new BufferAttribute(uvs, 2));
      geometry.setAttribute('aDepth', new BufferAttribute(depths, 1));
      geometry.setIndex(new BufferAttribute(indices, 1));
      // 水面带不是严格平面（有纵向坡降），需要真实法线
      geometry.computeVertexNormals();
      // 显式算包围球：后续加视锥剔除与分块调度时要用
      geometry.computeBoundingSphere();

      const mesh = new Mesh(geometry, this.createMaterial(river));
      mesh.name = `water-${river.id}`;
      // 排在所有不透明物体之后渲染，保证混合时河床已经绘制完毕
      mesh.renderOrder = 1;
      mesh.receiveShadow = false;
      mesh.castShadow = false;

      this.meshes.push(mesh);
      this.object3d.add(mesh);
    }

    return this.object3d;
  }

  /** 释放所有水面资源（换种子重新生成时必须调用，否则会泄漏 GPU 资源） */
  dispose() {
    for (const mesh of this.meshes) {
      this.object3d.remove(mesh);
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.meshes = [];
  }
}
