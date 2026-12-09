/**
 * 建筑体量（building mass）
 *
 * 本层只解决两件事：一栋楼在平面上占多大、有多高。
 * 没有立面、没有窗户、没有屋顶杂物 —— 那些是 P8 / P9 的事。
 *
 * 为什么先做体量
 *   体量是后面所有细节的骨架。一片城市在远景里成立不成立，取决于
 *   疏密、高差、退让这三件事，而不是窗户画得多细。反过来，
 *   立面再精致也救不回一片高度雷同、朝向随机的方块。
 *
 * 为什么高度用「层数」而不是米
 *   真实控规约束单栋建筑的指标是容积率与限高，落到图上就是层数。
 *   层数还能被 P8 的立面直接消费（每层排一排窗），并且保证所有楼高
 *   都是层高的整数倍 —— 否则会看到"窗格被切掉半层"这种一眼假的细节。
 *
 * 为什么用定向包围盒（OBB）而不是内切矩形
 *   地块是四边形但不保证与坐标轴对齐。取最长边方向作为朝向基准，
 *   再沿该方向做包围盒，就能同时拿到贴合地块的长宽与朝向。
 *   这样相邻建筑会顺着街区肌理排列，而不是各自随机转向 ——
 *   真实城市的建筑朝向由道路和地块边界决定，这一点是"像不像"的关键。
 *   包围盒的角会探出四边形，所以还要按角点逐个收缩到完全落入地块为止。
 *
 * 双轨说明
 *   权宜：中心度 + 噪声团块 + 地块面积推层数；体量来自 8 种参数化原型
 *   真实做法：层数/限高来自控规（FAR、限高、退线），建筑轮廓来自建筑基底图，
 *     体量本身来自报建 BIM/CIM 模型，原型归并只在远景 LOD 里才做
 *
 * 零 three.js 依赖，可整体搬进 Worker。
 */

import { clamp, fbm2D } from './noise.js';
import { createPrng } from './prng.js';
import { LAND_USE } from './landUse.js';

export const DEFAULT_BUILDING_PARAMS = {
  // 层高：同时是"楼高必须是层高整数倍"的量化步长
  floorHeight: 3.2,
  minFloors: 2,
  maxFloors: 46,
  // 密度为 0（城市边缘）时的基准层数
  baseFloors: 3,
  // 密度为 1（城市核心）时额外叠加的最大层数
  densityBoost: 30,
  // 单栋随机高度抖动幅度，避免整片楼高完全跟密度场走
  heightVariance: 0.3,
  // 高层簇的噪声频率：越低，高楼聚成的团越大
  clusterScale: 0.0021,
  // 高层簇强度：让高楼成团出现，而不是从中心均匀向外摊开
  clusterStrength: 0.5,
  // 覆盖率折算用的地块面积基准（与地块细分上限一致）：
  // 小于该值的地块更容易起塔楼，大于则趋于低层铺开
  lotAreaReference: 550,
  // 覆盖率折算强度
  lotAreaBias: 0.55,
  // 中心衰减的有效半径（相对 halfSize 的比例）
  edgeFalloff: 0.82,
  // 建筑退让地块边界的距离
  lotSetback: 2.2,
  // 最小可建尺寸，小于这个就判定为"地块太碎，盖不了楼"。
  // 6m 是沿街小商铺 / 联排住宅的真实最小面宽；
  // 地块细分上限下调到 550 ㎡ 后，8m 会把近一半可建地块整批判废
  minFootprintWidth: 6,
  minFootprintDepth: 6,
  // 建筑占（退让后）地块的比例范围
  coverageMin: 0.5,
  coverageMax: 0.9,
  // 留空比例：真实城市里总有空地、在建地块、纯绿地
  vacantChance: 0.05,
  // 朝向对齐时允许的最大收缩次数（每次收缩 8%）
  fitIterations: 14,
};

/**
 * 立面配色（sRGB 0~1）
 * 都是低饱和的城市立面常见色：混凝土灰、冷灰、暖砂、深灰、米白、玻璃蓝灰。
 * 刻意不给鲜艳色 —— 城市基调是灰的，鲜艳色只该出现在标志物和广告牌上。
 */
export const FACADE_COLORS = [
  [0.78, 0.78, 0.76],
  [0.66, 0.68, 0.71],
  [0.73, 0.69, 0.63],
  [0.58, 0.59, 0.58],
  [0.75, 0.72, 0.67],
  [0.52, 0.56, 0.6],
];

// 按层数分档的原型候选池。同一个池内随机，密度不同自然长出不同的城市肌理
const LOW_RISE_POOL = ['block', 'block', 'slab', 'courtyard'];
const MID_RISE_POOL = ['block', 'podium', 'stepped', 'podium', 'slab'];
const HIGH_RISE_POOL = ['stepped', 'podium', 'twin', 'octagon', 'crown'];

/**
 * 立面变体编号。渲染层的 P8 立面着色器按这个编号切换窗格比例：
 *   0 = 玻璃幕墙（窗大、竖缝细、反射强）
 *   1 = 横条窗  （带状长窗，上下是实墙，中层办公楼最常见）
 *   2 = 点窗    （窗小、间墙宽，住宅与老式办公）
 * 编号是数据契约的一部分，改顺序必须同步改 BuildingMesh 里的着色器分支。
 */
export const FACADE_VARIANTS = {
  glass: 0,
  ribbon: 1,
  punched: 2,
};

/**
 * 用地性质对层数的偏置
 * 同一密度场下，办公楼要比住宅高、工业厂房要矮 —— 这是容积率差异的直接体现。
 * 幅度刻意保守：偏置只调"同类地块之间的相对高低"，
 * 城市整体的中心-外围梯度仍由 density 掌握，否则中心区会被工业拉平。
 */
const LAND_USE_FLOOR_BIAS = {
  [LAND_USE.RESIDENTIAL]: 0.82,
  [LAND_USE.COMMERCIAL]: 1.25,
  [LAND_USE.BUSINESS]: 1.35,
  [LAND_USE.INDUSTRIAL]: 0.45,
};

/**
 * 按用地性质挑立面变体
 * 住宅与工业都是点窗（工业甚至是高侧窗），办公偏横条窗与幕墙，
 * 商业留给高度判断 —— 底商 + 塔楼的组合在高度上已经能区分开。
 */
function pickFacade(floors, landUse) {
  if (landUse === LAND_USE.RESIDENTIAL || landUse === LAND_USE.INDUSTRIAL) {
    return FACADE_VARIANTS.punched;
  }
  if (landUse === LAND_USE.BUSINESS) {
    return floors >= 14 ? FACADE_VARIANTS.glass : FACADE_VARIANTS.ribbon;
  }
  return floors >= 18 ? FACADE_VARIANTS.glass : floors >= 8 ? FACADE_VARIANTS.ribbon : FACADE_VARIANTS.punched;
}

/**
 * 取多边形最长边的单位方向，作为建筑朝向基准
 * @returns {[number, number]}
 */
function dominantEdgeDirection(polygon) {
  let bestX = 1;
  let bestZ = 0;
  let bestLength = -1;

  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const length = Math.hypot(dx, dz);
    if (length > bestLength) {
      bestLength = length;
      bestX = dx / length;
      bestZ = dz / length;
    }
  }

  return [bestX, bestZ];
}

/**
 * 点是否落在逆时针凸多边形内
 * 地块由凸四边形递归切分而来，始终是凸的，所以只要判断所有边的同侧性，
 * 不需要通用的射线法（后者在边界上还有精度坑）。
 */
function insideConvex(polygon, px, pz, eps = 1e-4) {
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const cross = (b[0] - a[0]) * (pz - a[1]) - (b[1] - a[1]) * (px - a[0]);
    if (cross < -eps) return false;
  }
  return true;
}

/**
 * 求地块的定向包围盒
 * @returns {{u: number[], v: number[], center: number[], width: number, depth: number, rotation: number}}
 */
function orientedBox(polygon) {
  const [ux, uz] = dominantEdgeDirection(polygon);
  // 平面内旋转 90°，与 u 构成正交基
  const vx = -uz;
  const vz = ux;

  let minS = Infinity;
  let maxS = -Infinity;
  let minT = Infinity;
  let maxT = -Infinity;

  for (const p of polygon) {
    const s = p[0] * ux + p[1] * uz;
    const t = p[0] * vx + p[1] * vz;
    if (s < minS) minS = s;
    if (s > maxS) maxS = s;
    if (t < minT) minT = t;
    if (t > maxT) maxT = t;
  }

  const midS = (minS + maxS) / 2;
  const midT = (minT + maxT) / 2;

  return {
    u: [ux, uz],
    v: [vx, vz],
    center: [ux * midS + vx * midT, uz * midS + vz * midT],
    width: maxS - minS,
    depth: maxT - minT,
    // three.js 中绕 Y 轴转 θ 会把局部 +X 映射到 (cosθ, 0, -sinθ)，
    // 要求它等于 u，于是 θ = atan2(-uz, ux)
    rotation: Math.atan2(-uz, ux),
  };
}

/**
 * 按层数与地块长宽比挑一个体量原型
 * 分档依据是最省的表达：低层做板楼段，中层做裙房带塔，高层做退台/双塔/塔楼。
 */
function pickPrototype({ floors, aspect, prng }) {
  // 长条地块优先板楼：比例接近 1:2 以上时，围合和塔楼都会显得别扭
  if (aspect >= 1.9 && floors < 16) {
    return prng.chance(0.6) ? 'slab' : 'block';
  }
  if (floors >= 16) return prng.pick(HIGH_RISE_POOL);
  if (floors >= 8) return prng.pick(MID_RISE_POOL);
  return prng.pick(LOW_RISE_POOL);
}

/**
 * @param {object} options
 * @param {Array} options.lots buildLots 的产物
 * @param {number} options.halfSize 世界半径，用于中心密度衰减
 * @param {number} [options.seed]
 * @param {object} [options.params]
 * @returns {{ buildings: Array, stats: object }}
 */
export function buildBuildings({ lots, halfSize = 1000, seed = 1, params = {} }) {
  const cfg = { ...DEFAULT_BUILDING_PARAMS, ...params };
  const prng = createPrng(seed >>> 0);

  const buildings = [];
  let vacantCount = 0;
  let tooSmallCount = 0;
  let greenSkippedCount = 0;

  for (const lot of lots) {
    // 绿地不放楼。先于留空判定，否则绿地会被统计成"闲置地块"，
    // 把用地构成的账算错（绿地是规划结果，不是没盖起来）
    if (lot.landUse === LAND_USE.GREEN) {
      greenSkippedCount++;
      continue;
    }

    // 留空：真实城市不会每块地都盖满
    if (prng.chance(cfg.vacantChance)) {
      vacantCount++;
      continue;
    }

    const box = orientedBox(lot.polygon);
    const [cx, cz] = box.center;
    const [ux, uz] = box.u;
    const [vx, vz] = box.v;

    // 退让 + 覆盖率：楼不能贴着地块边界盖，也要给通道和绿化留空间
    const coverage = prng.range(cfg.coverageMin, cfg.coverageMax);
    let halfW = Math.max(0, (box.width - cfg.lotSetback * 2) * 0.5) * coverage;
    let halfD = Math.max(0, (box.depth - cfg.lotSetback * 2) * 0.5) * coverage;

    // 包围盒的四个角可能探出四边形，逐步收缩直到完整落入地块
    let fits = false;
    for (let step = 0; step < cfg.fitIterations; step++) {
      const corners = [
        [cx + ux * halfW + vx * halfD, cz + uz * halfW + vz * halfD],
        [cx + ux * halfW - vx * halfD, cz + uz * halfW - vz * halfD],
        [cx - ux * halfW + vx * halfD, cz - uz * halfW + vz * halfD],
        [cx - ux * halfW - vx * halfD, cz - uz * halfW - vz * halfD],
      ];

      if (corners.every((corner) => insideConvex(lot.polygon, corner[0], corner[1]))) {
        fits = true;
        break;
      }

      halfW *= 0.92;
      halfD *= 0.92;
    }

    if (!fits || halfW * 2 < cfg.minFootprintWidth || halfD * 2 < cfg.minFootprintDepth) {
      tooSmallCount++;
      continue;
    }

    // 中心度：1 在市中心，0 在有效半径边缘
    const distRatio = Math.hypot(cx, cz) / Math.max(1, halfSize * cfg.edgeFalloff);
    // 指数 >1 让中心区收得更紧，形成明显的核心区而不是一整片高矮渐变
    const centerFactor = Math.pow(clamp(1 - distRatio, 0, 1), 1.6);

    // 噪声团块：让高楼成团出现，形成副中心与高低错落的组群
    const cluster = fbm2D(cx * cfg.clusterScale, cz * cfg.clusterScale, seed, { octaves: 3 });

    const density = clamp(
      centerFactor * 0.95 + (cluster - 0.5) * cfg.clusterStrength,
      0,
      1
    );

    // 地块越小越容易起塔楼（容积率被压在一小块地上是真实规律）
    const areaFactor = clamp(
      1.25 - (lot.area / cfg.lotAreaReference) * cfg.lotAreaBias,
      0.7,
      1.25
    );
    const jitter = prng.range(1 - cfg.heightVariance, 1 + cfg.heightVariance);
    const floorBias = LAND_USE_FLOOR_BIAS[lot.landUse] ?? 1;

    const floors = clamp(
      Math.round(
        (cfg.baseFloors + density * cfg.densityBoost * areaFactor * jitter) * floorBias
      ),
      cfg.minFloors,
      cfg.maxFloors
    );

    const aspect = Math.max(halfW, halfD) / Math.max(0.001, Math.min(halfW, halfD));
    const prototypeId = pickPrototype({ floors, aspect, prng });

    // 立面变体由用地性质决定（工业点窗、办公横条窗、住宅点窗）；
    // 近似规则交给 pickFacade，真实项目由建筑性质与立面方案给定
    const facade = pickFacade(floors, lot.landUse);

    // 幕墙的开间模数比住宅大：玻璃幕墙常见 4m 左右一格，
    // 点窗住宅/办公约 3.4m。模数写进 pitchScale，着色器就只需要一个乘法
    const pitchBase = facade === FACADE_VARIANTS.glass ? 1.25 : facade === FACADE_VARIANTS.ribbon ? 1.05 : 1.0;

    // 立面基色 + 逐栋亮度抖动。抖动是"同一配色方案不同批次涂料"的近似，
    // 幅度控制在 ±8%：再大就会像故意刷成两种颜色
    const baseColor = prng.pick(FACADE_COLORS);
    const shade = prng.range(0.92, 1.08);
    const tint = [
      baseColor[0] * shade,
      baseColor[1] * shade,
      baseColor[2] * shade,
    ];

    buildings.push({
      id: `building-${buildings.length}`,
      lotId: lot.id,
      blockId: lot.blockId,
      // 平面中心（世界坐标 XZ）
      center: [cx, cz],
      // 绕 Y 轴朝向：局部 +X 对齐地块最长边
      rotation: box.rotation,
      // 底面尺寸：width 沿局部 X，depth 沿局部 Z
      width: halfW * 2,
      depth: halfD * 2,
      // 底面高程：直接坐在地块台面上，不再各自算地形
      baseY: lot.elevation,
      floors,
      height: floors * cfg.floorHeight,
      // 层高随数据一起带出去：地标拉高时要按同一个层高重算高度，
      // 免得两处各写一份 3.2 而悄悄漂移
      floorHeight: cfg.floorHeight,
      prototype: prototypeId,
      footprintArea: halfW * halfD * 4,
      tint,
      // 是否地标，由 boostLandmarks 置位
      landmark: false,
      // ---- 以下三项供 P8 立面着色器使用（逐实例数据，走 InstancedBufferAttribute）----

      // 立面变体：高层幕墙、中层横条窗、低层点窗
      facade,
      // 逐栋随机种子（0~1）：窗格相位、间墙宽度、逐窗明暗都从它派生，
      // 保证同一栋楼内部一致、不同楼之间不重复
      variantSeed: prng.next(),
      // 窗距总倍数 = 变体基准模数 × 逐栋抖动。
      // 抖动解决"同一街区里相邻楼的窗距完全一致会读成贴图平铺"，
      // ±10% 是"看得出不同但不觉得乱"的幅度
      pitchScale: pitchBase * prng.range(0.9, 1.1),
    });
  }

  return {
    buildings,
    stats: {
      buildingCount: buildings.length,
      vacantLotCount: vacantCount,
      tooSmallLotCount: tooSmallCount,
      // 因用地性质为绿地而跳过建房的地块数（与 vacant 区分开）
      skippedGreenLotCount: greenSkippedCount,
    },
  };
}

export const DEFAULT_LANDMARK_PARAMS = {
  // 地标数量。3~5 栋足以撑起一条天际线；
  // 再多就不再是"地标"，而是把核心区整体拔高了一档
  count: 4,
  // 只有已经够高的楼才有资格被选中，否则会出现"矮子楼被拉成针"的怪状
  minFloors: 14,
  // 相对自身原高度的放大倍数
  boostMin: 1.5,
  boostMax: 2.0,
  // 地标之间的最小间距（米）。挤在一起就读不出地标了
  minSpacing: 220,
  // 判定"邻域"的半径（米）：地标要在这个范围内最高
  neighbourRadius: 300,
  // 支配系数：地标至少是邻域最高楼的多少倍
  dominanceMin: 1.35,
  dominanceMax: 1.6,
  // 地标允许突破常规限高（真实项目里地标是单独批的设计方案）
  maxFloors: 64,
  // 地标只用塔类原型，不能是个大板楼
  prototypes: ['crown', 'stepped', 'octagon'],
};

/**
 * 地标天际线：挑几栋已经够高的楼再拉高，让它们在自己的视野范围内最高
 *
 * 为什么不是"预先指定几个位置盖地标"
 *   地标的意义来自与周围的对比。如果先在天上点几个点再往下盖，
 *   周围楼是后来生成的，很容易出现"地标周围也是一片高楼"的失效情形。
 *   反过来从已生成的高楼里挑、再拉开距离、最后拔高，
 *   就保证了每一栋地标都明显高出自己的邻居。
 *
 * 为什么必须分两趟算高度
 *   第一趟只按"自己的倍数"放大是不够的：候选是按间距挑的，
 *   凑数的第 4 栋原本可能只有 15 层，放大 1.8 倍也才 27 层，
 *   而隔壁就有一栋 34 层的普通楼 —— 那它就不是地标，只是一栋普通楼。
 *   （这是第一版的实测结果：有个"地标"与邻域最高楼的比值只有 0.88。）
 *   所以第二趟改为以「邻域最高 × 支配系数」为下限，保证名副其实。
 *
 * 会在原地修改传入的 buildings（层数、高度、原型、立面变体、landmark 标记），
 * 所以必须在 buildRooftops 之前调用 —— 屋顶设备的可用屋面取决于最终原型。
 *
 * @returns {number} 实际选中的地标数量
 */
export function boostLandmarks({ buildings, seed = 1, params = {} }) {
  const cfg = { ...DEFAULT_LANDMARK_PARAMS, ...params };
  const prng = createPrng(seed >>> 0);

  // ---- 第一趟：从已生成的高楼里挑候选，并强制拉开间距 ----
  const candidates = buildings
    .filter((building) => building.floors >= cfg.minFloors)
    .sort((a, b) => b.floors - a.floors);

  const chosen = [];
  for (const building of candidates) {
    if (chosen.length >= cfg.count) break;
    const tooClose = chosen.some(
      (other) =>
        Math.hypot(
          other.center[0] - building.center[0],
          other.center[1] - building.center[1]
        ) < cfg.minSpacing
    );
    if (tooClose) continue;
    chosen.push(building);
  }

  // ---- 第二趟：按邻域最高楼定高 ----
  // 邻域统计只算非地标，避免地标之间互相把对方顶高、形成正反馈
  for (const building of chosen) {
    let neighbourMax = 0;
    for (const other of buildings) {
      if (other === building || other.landmark || chosen.includes(other)) continue;
      const distance = Math.hypot(
        other.center[0] - building.center[0],
        other.center[1] - building.center[1]
      );
      if (distance <= cfg.neighbourRadius && other.floors > neighbourMax) {
        neighbourMax = other.floors;
      }
    }

    const selfBoost = Math.round(building.floors * prng.range(cfg.boostMin, cfg.boostMax));
    const dominance = Math.round(
      neighbourMax * prng.range(cfg.dominanceMin, cfg.dominanceMax) + prng.int(1, 4)
    );
    const floors = Math.min(
      cfg.maxFloors,
      Math.max(cfg.minFloors, Math.max(selfBoost, dominance))
    );

    building.floors = floors;
    // 用建筑自己带出来的层高重算，保证仍是层高的整数倍（P8 立面依赖这点）
    building.height = floors * building.floorHeight;
    // 换塔类原型 + 玻璃幕墙：地标几乎都是幕墙塔楼
    building.prototype = prng.pick(cfg.prototypes);
    building.facade = FACADE_VARIANTS.glass;
    building.landmark = true;
  }

  return chosen.length;
}
