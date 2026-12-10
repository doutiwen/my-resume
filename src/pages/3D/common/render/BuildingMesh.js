/**
 * 建筑体量 + 程序化立面渲染（GPU 实例化）
 * ============================================================================
 * 一、为什么用 InstancedMesh
 *   当前规模约 700 栋楼（绿地地块不放楼）。如果每栋一个 Mesh，就是 700 个 drawcall，
 *   而它们其实只共用 8 种几何体，区别只有位置 / 朝向 / 尺寸 / 立面参数 ——
 *   这正是 GPU 实例化最典型的场景：8 个 drawcall 画完全部。
 *   逐实例的差异全部走 InstancedBufferAttribute：
 *     instanceTint   立面基色（sRGB 已在 CPU 侧转线性）
 *     instancePose   建筑中心 X、底面高程 Y、建筑中心 Z
 *     instanceStyle  变体种子、立面变体编号、窗距抖动系数
 *   加一个新维度只要加一个通道，不用改几何体，也不用重新合批。
 *
 * 二、窗格为什么必须按世界坐标算，不能用 UV
 *   原型几何体是"单位空间"的（占位 1×1、高 1），靠实例矩阵做非均匀缩放
 *   变成真实的宽高深。如果窗格用 UV 或模型坐标算，缩放会把窗格一起拉长：
 *   18m 宽和 40m 宽的同一原型，窗户会被拉成 1:2 的长条，一眼看出来是贴图。
 *   所以这里用世界坐标反推建筑的"米制"方位，窗距恒为几米，
 *   与建筑尺寸完全解耦。
 *
 * 三、立面坐标怎么从世界坐标得到
 *   已知片段世界位置 P 和建筑底面中心 C（instancePose）：
 *     rel  = P − C                     相对建筑底面的偏移（米）
 *     层号 = rel.y / 3.2               竖直方向，从建筑自己的底面起算
 *   水平方向不能用 rel.x / rel.z —— 建筑是绕 Y 旋转过的，直接取会把
 *   斜向立面算错。正确做法是把 rel 投影到"该立面的水平切线"上：
 *     nh      = normalize(worldNormal.xz)   立面的水平法线
 *     tangent = (−nh.z, nh.x)               水平切线（法线绕 Y 转 90°）
 *     u       = dot(rel.xz, tangent)        沿立面的米制距离
 *   这样无论立面朝向如何、无论原型是方块还是八棱柱，
 *   每一面自己的窗列都能对正，不会出现斜面上的相位跳变。
 *
 * 四、三个变体（与 generator/buildings.js 的 FACADE_VARIANTS 一一对应）
 *   0 玻璃幕墙：窗占 96% 宽 × 78% 高，竖缝极细（约 0.2m，接近真实幕墙型材宽度），
 *               粗糙度低、金属度高（强反射）。竖缝不能粗，一粗就从"幕墙"变成"格栅"
 *   1 横条窗  ：窗占 94% 宽 × 40% 高，横向长带，上下是实墙
 *   2 点窗    ：窗占 52% 宽 × 52% 高，间墙宽，住宅与老式办公
 *   首层单独处理成通宽橱窗 —— 这一条能显著拉开"像建成城市"和"像一堆方块"的差距。
 *
 * 五、抗锯齿与远景闪烁
 *   3.4m 的窗距在几百米外只有不到一个像素，直接算会满屏闪烁。
 *   这里用 fwidth 估计窗格的屏幕空间变化率，超过阈值时把窗格淡出成
 *   "平均覆盖率"的纯色 —— 等价于一次极廉价的手工 mipmap。
 *   代价是远处看不到窗户细节，但那本来也看不见，收益是不会闪。
 *
 * 六、逐窗明暗抖动
 *   同一个变体里如果每扇窗都一模一样，整片立面会读成"贴图平铺"。
 *   这里对"第几层第几列"做哈希，给每扇窗 ±20% 的亮度差，
 *   模拟窗帘、百叶、室内灯与反射方向的差异。幅度刻意不大：
 *   再大就会像马赛克，而不是玻璃。
 *
 * 七、双轨说明
 *   权宜：程序化窗格 + 逐实例哈希抖动，全部在片元着色器里算，零贴图
 *   真实做法：立面来自建筑立面图 / BIM 的幕墙分格，窗户位置是真实构件；
 *     有贴图预算时用去重后的立面图集（每栋楼不同的部分走 per-instance UV 偏移），
 *     夜景亮灯走独立的 emissive 图与入住率模型
 * ============================================================================
 */

import {
  Group,
  InstancedMesh,
  InstancedBufferAttribute,
  MeshStandardNodeMaterial,
  Object3D,
  Color,
} from 'three/webgpu';
import {
  attribute,
  positionWorld,
  normalWorld,
  vec3,
  float,
  abs,
  dot,
  floor,
  fract,
  fwidth,
  max,
  mix,
  normalize,
  sin,
  smoothstep,
  step,
  uniform,
} from 'three/tsl';
import { BUILDING_PROTOTYPES } from './BuildingPrototypes.js';

// 层高：必须与 generator/buildings.js 的 DEFAULT_BUILDING_PARAMS.floorHeight 一致。
// 不一致的后果是窗格与真实楼层错位，而且错位量会随楼层累积
const FLOOR_HEIGHT = 3.2;
// 窗间距基准（米）。实际间距 = 该值 × 逐栋抖动系数
const WINDOW_PITCH = 3.4;

export class BuildingMesh {
  constructor() {
    this.object3d = new Group();
    this.items = [];
    // 所有原型共用一个材质：差异全在实例属性里，没必要每个原型编一份着色器
    this.material = null;
    // 夜间系数（0~1），由 Scene3D.setTimeOfDay 同步；只影响窗光自发光
    this.uNight = uniform(0);
    // 入场动画状态：null 表示未播放过
    this.intro = null;
    this.introDummy = new Object3D();
    // 每个原型一个 InstancedMesh，这里记录批次信息供 HUD 展示
    this.batches = [];
  }

  /** 同步昼夜系数：白天为 0，窗光完全关闭，不会影响白天的画面 */
  setNightFactor(value) {
    this.uNight.value = Math.min(1, Math.max(0, value));
  }

  /**
   * 播放入场动画：所有楼从地面升起，按到城市中心的距离错峰
   *
   * 只改实例矩阵，不改几何、不重建批次：
   *   660 栋楼每帧重写矩阵在 CPU 上是零头开销，
   *   而矩阵驱动的阴影会跟着楼一起长高，不需要额外处理。
   */
  playIntro({ duration = 1.3, stagger = 0.5 } = {}) {
    if (!this.items.length) return false;
    this.intro = { duration, stagger, elapsed: 0, active: true };
    this.updateIntro(0);
    return true;
  }

  /**
   * 推进入场动画
   * @param {number} delta 秒
   * @returns {boolean} 是否仍在播放
   */
  advanceIntro(delta) {
    const intro = this.intro;
    if (!intro?.active) return false;

    intro.elapsed += Math.max(0, Math.min(0.1, delta));
    if (intro.elapsed >= intro.duration + intro.stagger) {
      intro.active = false;
      this.updateIntro(intro.duration + intro.stagger);
      return false;
    }

    this.updateIntro(intro.elapsed);
    return true;
  }

  /** 按当前时间重写所有实例的矩阵 */
  updateIntro(elapsed) {
    const intro = this.intro;
    if (!intro) return;

    const dummy = this.introDummy;
    for (const item of this.items) {
      const list = item.mesh.userData.buildings;
      for (let i = 0; i < list.length; i++) {
        const building = list[i];
        // 离中心越远越晚动工，城市从核心区向外长开
        const delay = item.delays[i] * intro.stagger;
        const t = Math.max(0, Math.min(1, (elapsed - delay) / intro.duration));
        // easeInOutCubic：起步与收尾都慢，中段升起，读起来像"施工"而不是弹簧
        const eased =
          t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        // 底面锚定：几何原点在楼底，只缩 Y 不会陷进地面
        const height = Math.max(0.001, building.height * eased);
        // 横向同时从 82% 展开到 100%，避免升起时像一张纸片
        const footprint = 0.82 + 0.18 * eased;

        dummy.position.set(building.center[0], building.baseY, building.center[1]);
        dummy.rotation.set(0, building.rotation, 0);
        dummy.scale.set(building.width * footprint, height, building.depth * footprint);
        dummy.updateMatrix();
        item.mesh.setMatrixAt(i, dummy.matrix);
      }
      item.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /**
   * 构建立面材质（TSL 节点图）
   *
   * 一次构造，所有原型共用。所有"逐栋"的差异都从实例属性读，
   * 所以着色器里没有任何 uniform 需要随建筑更新。
   */
  createFacadeMaterial() {
    // ---- 逐实例输入 ----
    const tint = attribute('instanceTint', 'vec3');
    const pose = attribute('instancePose', 'vec3');
    const style = attribute('instanceStyle', 'vec3');

    const variantSeed = style.x;
    const variant = style.y;
    const pitchScale = style.z;

    // ---- 1. 世界坐标 → 米制立面坐标 ----
    // rel.y 天然就是"离自己底面的高度"，所以楼层从每栋楼的底层开始排，
    // 不会因为台地高程不同而让某栋楼的窗被切掉半层
    const rel = positionWorld.sub(pose);

    // 水平法线（归一化）。屋面与底面在这里会得到零向量，
    // 归一化零向量会产出 NaN，而 NaN * 0 仍是 NaN，会把屋面色一起污染掉。
    // 所以先加一个极小偏移，让竖直面的方向不受影响、水平面得到任意合法方向
    // （屋面本来就被 vertical 屏蔽，取哪个方向都无所谓）
    const normalH = normalize(
      vec3(normalWorld.x, float(0), normalWorld.z).add(vec3(0.0001, float(0), 0.0001))
    );
    // 法线绕 Y 轴转 90° 得到该面的水平切线
    const tangent = vec3(normalH.z.negate(), float(0), normalH.x);
    // 沿立面的米制距离：与建筑尺寸、朝向完全解耦
    const facadeU = dot(vec3(rel.x, float(0), rel.z), tangent);

    const rowCoord = rel.y.div(float(FLOOR_HEIGHT));
    const colCoord = facadeU.div(float(WINDOW_PITCH).mul(pitchScale));

    // ---- 2. 区分竖直立面 / 屋面 ----
    // 竖直面 |n.y| ≈ 0，屋面 |n.y| = 1。屋面不画窗，用另一种颜色
    const vertical = step(abs(normalWorld.y), float(0.7));

    // ---- 3. 按变体取窗格比例 ----
    // variant 取值 0/1/2，用三路 step 做 one-hot 选择，
    // 不用 if：着色器里的分支会让同批实例走不同路径，反而更慢
    const isGlass = step(variant, float(0.5));
    const isRibbon = step(float(0.5), variant).mul(step(variant, float(1.5)));
    const isPunched = step(float(1.5), variant);

    const winW = isGlass
      .mul(float(0.96))
      .add(isRibbon.mul(float(0.94)))
      .add(isPunched.mul(float(0.52)));
    const winH = isGlass
      .mul(float(0.78))
      .add(isRibbon.mul(float(0.4)))
      .add(isPunched.mul(float(0.52)));

    // ---- 4. 窗格遮罩 ----
    const cellU = fract(colCoord);
    const cellV = fract(rowCoord);
    // 到窗格中心的距离（0 在格子中心，0.5 在格子边界）
    const du = abs(cellU.sub(float(0.5)));
    const dv = abs(cellV.sub(float(0.5)));

    // 首层做成通宽橱窗：rowCoord < 0.55 时把窗口宽度推到接近满格。
    // 注意 smoothstep 的 edge0 必须小于 edge1（WGSL/GLSL 都要求），
    // 需要反向过渡时一律写 ascending + oneMinus()，不能直接交换两个边界
    const groundBand = smoothstep(float(0.55), float(1.05), rowCoord).oneMinus();
    const halfW = mix(winW.mul(float(0.5)), float(0.43), groundBand);
    const halfH = winH.mul(float(0.5));

    // 边缘用上下各 2cm 的 smoothstep 做抗锯齿，否则窗框会是一条硬阶梯
    const maskU = smoothstep(halfW.sub(float(0.02)), halfW.add(float(0.02)), du).oneMinus();
    const maskV = smoothstep(halfH.sub(float(0.02)), halfH.add(float(0.02)), dv).oneMinus();

    // ---- 5. 远景淡出（廉价 mipmap）----
    // fwidth 给出窗格坐标在屏幕上的变化率。值接近 1 表示一个像素跨了一整格，
    // 这时窗格已经无法表达，继续算只会闪烁
    const footprint = fwidth(colCoord).add(fwidth(rowCoord));
    const detail = smoothstep(float(0.3), float(0.9), footprint).oneMinus();
    const averageCoverage = winW.mul(winH);

    const windowMask = mix(averageCoverage, maskU.mul(maskV), detail)
      .mul(vertical)
      .mul(step(float(0), rel.y));

    // ---- 6. 颜色 ----
    // 这里是全篇最反直觉的一处：玻璃幕墙必须"框暗、玻璃亮"，而不是反过来。
    // 幕墙的可见部分是深色铝型材 + 层间梁，玻璃比它们更亮（反射天空）。
    // 如果按"窗=暗、墙=亮"的直觉去做，整栋楼会变成深色底上的白色网格线，
    // 读起来像线框模型而不是楼 —— 这是第一版实际踩到的坑。
    // 而点窗 / 横条窗正好相反：墙面是浅色涂料或石材，窗洞是暗的。

    // 幕墙：型材与层间梁，比玻璃暗得多
    const frameGlass = tint.mul(float(0.3));
    // 点窗 / 横条窗：墙面本体就是基色
    const frameSolid = tint;
    const frameColor = mix(frameSolid, frameGlass, isGlass);

    // 点窗 / 横条窗的玻璃：室内比外面暗，接近暗青灰
    const glassSolid = mix(tint.mul(float(0.22)), vec3(0.09, 0.13, 0.17), float(0.5));
    // 幕墙玻璃：反射天空，比型材亮，偏冷
    const glassCurtain = mix(tint.mul(float(0.7)), vec3(0.3, 0.38, 0.44), float(0.5));
    const glassColor = mix(glassSolid, glassCurtain, isGlass);

    // 逐窗亮度抖动：用"第几层第几列"做哈希，保证同一扇窗内部颜色一致，
    // 相邻窗不同。用 fract 坐标直接哈希会变成窗内渐变，读起来像脏污而不是窗帘
    const cellId = floor(colCoord).mul(float(1.7)).add(floor(rowCoord).mul(float(31.3)))
      .add(variantSeed.mul(float(97.0)));
    const windowHash = fract(sin(cellId).mul(float(43758.5453)));
    const shadedGlass = glassColor.mul(mix(float(0.82), float(1.22), windowHash));

    const facadeColor = mix(frameColor, shadedGlass, windowMask);
    // 屋面：这类体量原型都是平屋顶，实际是防水层 + 设备，比墙面暗且偏灰绿
    const roofColor = mix(tint.mul(float(0.42)), vec3(0.26, 0.27, 0.25), float(0.55));
    const finalColor = mix(roofColor, facadeColor, vertical);

    // ---- 7. 粗糙度 / 金属度也要跟着变 ----
    // 只改颜色不改材质参数的话，玻璃会读成"深色涂料"：没有高光、没有反射。
    // 真实玻璃是电介质，但写实风格化下给一点金属度能让天空反射更明显，
    // 这是"看起来像玻璃"比"物理正确"更有效的取舍
    const roughness = mix(
      mix(float(0.86), float(0.95), vertical.oneMinus()),
      float(0.22),
      windowMask
    );
    const metalness = mix(float(0.02), float(0.3), windowMask);

    // ---- 8. 夜间窗光 ----
    // 亮灭用独立哈希：复用亮度哈希的话，整片立面会同时变亮变暗，
    // 读起来像呼吸灯，而不是"不同住户开着不同的灯"
    const litSeed = fract(sin(cellId.mul(float(2.17))).mul(float(43758.5453)));
    const lit = step(float(0.56), litSeed);
    // 首层橱窗常亮：夜景里最亮的一层永远是临街商业
    const litMask = max(lit, groundBand.mul(float(0.92))).mul(windowMask);
    // 玻璃幕墙偏冷白，住宅/砖石偏暖黄
    const lampColor = mix(vec3(1.0, 0.68, 0.34), vec3(0.68, 0.8, 1.0), isGlass);
    const emissiveWindows = lampColor
      .mul(litMask)
      .mul(mix(float(0.7), float(1.5), windowHash))
      .mul(this.uNight)
      .mul(2.6);

    const material = new MeshStandardNodeMaterial();
    material.colorNode = finalColor;
    material.roughnessNode = roughness;
    material.metalnessNode = metalness;
    // 自发光同时参与光照与 MRT 的 emissive 通道，后处理只对这一通道做 Bloom
    material.emissiveNode = emissiveWindows;

    return material;
  }

  /**
   * @param {object} city dataSource.generateTile() 的产物，需要 city.buildings
   */
  build(city) {
    const buildings = city.buildings || [];
    if (!buildings.length) return this.object3d;

    // 按原型分组：未知原型统一回落到 block，避免脏数据导致整批渲染不出来
    const groups = new Map();
    for (const building of buildings) {
      const key = BUILDING_PROTOTYPES[building.prototype] ? building.prototype : 'block';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(building);
    }

    this.material = this.createFacadeMaterial();

    const dummy = new Object3D();
    const color = new Color();

    for (const [id, list] of groups) {
      const prototype = BUILDING_PROTOTYPES[id];
      const geometry = prototype.create();

      const tints = new Float32Array(list.length * 3);
      const poses = new Float32Array(list.length * 3);
      const styles = new Float32Array(list.length * 3);
      // 入场动画的错峰权重：0 = 城市中心，1 = 最外围
      const delays = new Float32Array(list.length);
      const halfSize = city.halfSize || 1000;

      const mesh = new InstancedMesh(geometry, this.material, list.length);
      mesh.name = `buildings-${id}`;
      // 拾取用：instanceId 直接下标到建筑记录，不要在点击时再猜
      mesh.userData.buildings = list;

      for (let i = 0; i < list.length; i++) {
        const building = list[i];

        dummy.position.set(building.center[0], building.baseY, building.center[1]);
        dummy.rotation.set(0, building.rotation, 0);
        dummy.scale.set(building.width, building.height, building.depth);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);

        // 生成层的 tint 是 sRGB 0~1，转成线性空间后交给着色器
        color.setRGB(building.tint[0], building.tint[1], building.tint[2]).convertSRGBToLinear();
        tints[i * 3] = color.r;
        tints[i * 3 + 1] = color.g;
        tints[i * 3 + 2] = color.b;

        // 立面着色器用它算"离底面多高、离中心多远"
        poses[i * 3] = building.center[0];
        poses[i * 3 + 1] = building.baseY;
        poses[i * 3 + 2] = building.center[1];

        styles[i * 3] = building.variantSeed;
        styles[i * 3 + 1] = building.facade;
        styles[i * 3 + 2] = building.pitchScale;

        delays[i] = Math.min(
          1,
          Math.hypot(building.center[0], building.center[1]) / halfSize
        );
      }

      geometry.setAttribute('instanceTint', new InstancedBufferAttribute(tints, 3));
      geometry.setAttribute('instancePose', new InstancedBufferAttribute(poses, 3));
      geometry.setAttribute('instanceStyle', new InstancedBufferAttribute(styles, 3));

      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      // 实例矩阵写完后必须重算包围球：
      // 否则视锥剔除会按"单位盒"判断，相机一动整批楼就被裁掉
      mesh.computeBoundingSphere();

      this.object3d.add(mesh);
      this.items.push({ mesh, geometry, delays });
      this.batches.push({ id, label: prototype.label, count: list.length });
    }

    return this.object3d;
  }

  /** 批次摘要，供 HUD 展示"840 栋楼 → 8 个批次" */
  getBatchSummary() {
    return {
      batchCount: this.batches.length,
      instanceCount: this.batches.reduce((sum, batch) => sum + batch.count, 0),
    };
  }

  /** 拾取目标：每个原型一个 InstancedMesh，命中后用 instanceId 取 userData.buildings */
  getPickables() {
    return this.items.map((item) => item.mesh);
  }

  dispose() {
    for (const item of this.items) {
      this.object3d.remove(item.mesh);
      // InstancedMesh 自己持有一份实例矩阵缓冲，统一由 dispose 释放
      item.mesh.dispose?.();
      item.geometry.dispose();
    }
    if (this.material) {
      this.material.dispose();
      this.material = null;
    }
    this.intro = null;
    this.items = [];
    this.batches = [];
  }
}
