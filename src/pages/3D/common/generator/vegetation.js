/**
 * 植被与街具（vegetation & street furniture）
 *
 * 只产出"实例的落位与尺寸"，不碰 three.js —— 渲染层的
 * TreeMesh / StreetLightMesh 负责把这些记录变成 InstancedMesh。
 * 因此本模块同样可以整体搬进 Worker。
 *
 * 三件事，各自的规则来源不同：
 *   ① 行道树：沿人行道靠路缘石一侧，按株距排布。
 *      株距是硬约束（8~10m 是规范与养护共同决定的），
 *      两侧同相位排布，才能看出"一条街"而不是"一片树"。
 *   ② 公园树：只落在用地性质为绿地的地块内，按抖动网格撒点。
 *      绿地地块本来就不建房，所以树与建筑不可能重叠 ——
 *      不用做碰撞检测，是因为上游已经把冲突消掉了。
 *   ③ 路灯：沿人行道靠路缘石一侧按更大间距交错布置，灯臂朝向车道。
 *      交错是为了让两侧光斑互补，同侧对齐只是为了施工方便。
 *
 * 路口避让
 *   每条路的首末株不按自身半宽算，而按"两端节点上最宽的那条路"算。
 *   否则支路（12m）汇入主干路（42m）时，支路的树会种进主干路的路口里。
 *   这个宽度表在第一步就统计好，后面所有避让都查它。
 *
 * 建筑避让
 *   地块退线是从街区边界（道路中心线围成的格子）起算的，
 *   所以在路口附近，少数建筑的轮廓会探进人行道 —— 树如果照株距硬排，
 *   就会有三四百棵长在楼里（实测 304 棵）。
 *   这里用建筑 OBB + 均匀网格做一次过滤，被挡住的树位直接跳过。
 *   宁可树列断一截，也不要树穿墙；断口在人行道上读起来就是"这里有个出入口"。
 *
 * 双轨说明
 *   权宜：规则排布 + PRNG 抖动
 *   真实做法：行道树来自绿化施工图（树种、胸径、株距、树池位置），
 *     公园树来自景观方案的点位图；路灯来自照明专项设计的灯位图，
 *     还要校核照度与眩光
 */

import { ROAD_TEMPLATES } from './roadTemplates.js';
import { createPrng, deriveSeed } from './prng.js';
import { area, centroid, insetPolygon } from './polygon.js';

/** 人行道相对车行道的抬高量，与 RoadMeshBuilder 的 CURB_HEIGHT 对应 */
const SIDEWALK_LIFT = 0.15;

/** 树冠色板（sRGB 0~1）。城市行道树偏深绿，公园树允许偏黄绿 */
const STREET_CROWN_COLORS = [
  [0.24, 0.35, 0.18],
  [0.27, 0.38, 0.2],
  [0.22, 0.33, 0.17],
  [0.29, 0.4, 0.22],
];
const PARK_CROWN_COLORS = [
  [0.25, 0.37, 0.19],
  [0.3, 0.42, 0.21],
  [0.33, 0.44, 0.24],
  [0.21, 0.32, 0.16],
  [0.28, 0.4, 0.26],
];

export const DEFAULT_VEGETATION_PARAMS = {
  // 行道树株距（米）
  streetTreeSpacing: 9,
  // 树心到路缘石的距离：太近会顶到车行道，太远就种到人行道中间变成路障
  streetTreeCurbInset: 1.1,
  // 路口避让：两端节点最宽道路的半宽 + 该余量（米）
  junctionClearance: 4,
  // 行道树高度范围（米），按道路等级分档
  streetTreeHeight: {
    arterial: { min: 4.2, max: 5.4 },
    collector: { min: 3.6, max: 4.6 },
    local: { min: 2.8, max: 3.8 },
  },
  // 公园树：抖动网格间距与地块内缩距离
  parkTreeSpacing: 7,
  parkTreeJitter: 0.36,
  parkEdgeInset: 3.5,
  parkTreeHeight: { min: 4.5, max: 7.5 },
  // 公园树的最小可撒点面积：太小的一块绿地就留成草坪，不硬塞树
  minParkArea: 120,
  // 路灯：间距、灯杆高度
  streetLightSpacing: 32,
  streetLightCurbInset: 0.6,
  streetLightHeight: { arterial: 9, collector: 7, local: 5 },
};

/** 点到逆时针凸多边形内部的判定（地块由凸四边形切分而来） */
function insideConvex(polygon, px, pz, eps = 1e-4) {
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const cross = (b[0] - a[0]) * (pz - a[1]) - (b[1] - a[1]) * (px - a[0]);
    if (cross < -eps) return false;
  }
  return true;
}

/** 点是否落在建筑的定向包围盒内（可外扩 pad） */
function insideBuilding(building, px, pz, pad) {
  const dx = px - building.center[0];
  const dz = pz - building.center[1];
  const cos = Math.cos(building.rotation);
  const sin = Math.sin(building.rotation);
  // 世界坐标 → 建筑局部坐标（rotation 把局部 +X 映射到 (cos, −sin)）
  const localX = dx * cos - dz * sin;
  const localZ = dx * sin + dz * cos;
  return (
    Math.abs(localX) < building.width / 2 + pad &&
    Math.abs(localZ) < building.depth / 2 + pad
  );
}

/**
 * 建筑碰撞过滤器：均匀网格 + OBB 精确判定
 * 几千个树位 × 几百栋楼如果用双重循环是几十万次，网格索引后每株只查邻近三五栋。
 * @returns {(x:number, z:number, pad:number) => boolean} 命中表示该位置被建筑占用
 */
function createBuildingFilter(buildings) {
  if (!buildings?.length) return () => false;

  const CELL = 40;
  const cells = new Map();
  const key = (i, j) => `${i}_${j}`;

  for (const building of buildings) {
    // OBB 的世界轴对齐包围盒半尺寸，用于把建筑放进所有覆盖到的格子
    const cos = Math.abs(Math.cos(building.rotation));
    const sin = Math.abs(Math.sin(building.rotation));
    const hx = (cos * building.width + sin * building.depth) / 2;
    const hz = (sin * building.width + cos * building.depth) / 2;

    const i0 = Math.floor((building.center[0] - hx) / CELL);
    const i1 = Math.floor((building.center[0] + hx) / CELL);
    const j0 = Math.floor((building.center[1] - hz) / CELL);
    const j1 = Math.floor((building.center[1] + hz) / CELL);

    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const cellKey = key(i, j);
        let list = cells.get(cellKey);
        if (!list) {
          list = [];
          cells.set(cellKey, list);
        }
        list.push(building);
      }
    }
  }

  return (x, z, pad = 0) => {
    const i = Math.floor(x / CELL);
    const j = Math.floor(z / CELL);
    // pad 远小于格子尺寸（最大 1m），查 3×3 邻域一定覆盖
    for (let di = -1; di <= 1; di++) {
      for (let dj = -1; dj <= 1; dj++) {
        const list = cells.get(key(i + di, j + dj));
        if (!list) continue;
        for (const building of list) {
          if (insideBuilding(building, x, z, pad)) return true;
        }
      }
    }
    return false;
  };
}

/**
 * 把中心线折线转成站点：位置、水平法线、累计里程
 * 法线与 RoadMeshBuilder 完全一致（切线绕 y 轴转 90°），
 * 这样"横向偏移"在两个模块里指的是同一侧，树才可能种在路缘石上。
 */
function buildStations(centerline) {
  const stations = [];
  let travelled = 0;

  for (let k = 0; k < centerline.length; k++) {
    const p = centerline[k];
    const prev = centerline[Math.max(k - 1, 0)];
    const next = centerline[Math.min(k + 1, centerline.length - 1)];
    let tx = next[0] - prev[0];
    let tz = next[2] - prev[2];
    const len = Math.hypot(tx, tz) || 1;
    tx /= len;
    tz /= len;

    if (k > 0) {
      travelled += Math.hypot(p[0] - prev[0], p[2] - prev[2]);
    }

    stations.push({
      x: p[0],
      y: p[1],
      z: p[2],
      nx: -tz,
      nz: tx,
      along: travelled,
    });
  }

  return stations;
}

/** 按沿程里程插值出一个站点。道路只有 4~5 个站点，线性扫描足够 */
function sampleAlong(stations, distance) {
  if (distance <= 0) return stations[0];
  const last = stations[stations.length - 1];
  if (distance >= last.along) return last;

  for (let i = 1; i < stations.length; i++) {
    if (distance > stations[i].along) continue;
    const a = stations[i - 1];
    const b = stations[i];
    const span = b.along - a.along || 1;
    const t = (distance - a.along) / span;
    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      z: a.z + (b.z - a.z) * t,
      nx: a.nx + (b.nx - a.nx) * t,
      nz: a.nz + (b.nz - a.nz) * t,
      along: distance,
    };
  }

  return last;
}

/** 横断面里左右人行道的内侧边缘偏移（相对中心线，带符号） */
function sidewalkEdges(template, halfWidth) {
  let leftEdge = null;
  let rightEdge = null;
  let leftWidth = 0;
  let rightWidth = 0;

  let cursor = -halfWidth;
  for (let i = 0; i < template.layers.length; i++) {
    const layer = template.layers[i];
    const left = cursor;
    const right = cursor + layer.width;
    cursor = right;

    if (layer.type !== 'sidewalk') continue;
    // 第一条人行道是左侧，最后一条是右侧
    if (leftEdge === null) {
      leftEdge = right;
      leftWidth = layer.width;
    }
    rightEdge = left;
    rightWidth = layer.width;
  }

  return { leftEdge, rightEdge, leftWidth, rightWidth };
}

/**
 * 统计每个节点上最宽道路的半宽
 * 用于路口避让：支路的树要躲开主干路的路口范围，而不是只躲开自己
 */
function nodeMaxHalfWidth(roads) {
  const map = new Map();
  const update = (nodeId, half) => {
    const current = map.get(nodeId) || 0;
    if (half > current) map.set(nodeId, half);
  };

  for (const road of roads) {
    const half = road.width / 2;
    update(road.from, half);
    update(road.to, half);
  }

  return map;
}

/** 从色板里取一个颜色并加一点亮度抖动 */
function pickTint(palette, prng) {
  const base = prng.pick(palette);
  const shade = prng.range(0.9, 1.1);
  return [base[0] * shade, base[1] * shade, base[2] * shade];
}

/**
 * 行道树 + 路灯
 * 同一条路的两侧共用一套沿程位置，保证"对植"的整齐感；
 * 每侧用自己的 PRNG 派生高矮与色相，避免两排树像镜像复制。
 */
function buildRoadside({ roads, seed, cfg, isBlocked, blocked }) {
  const trees = [];
  const lights = [];

  const maxHalfWidth = nodeMaxHalfWidth(roads);

  for (const road of roads) {
    // 桥面两侧没有可站人的路基，不种树不立灯
    if (road.bridge) continue;
    const stations = buildStations(road.centerline);
    if (stations.length < 2) continue;

    const length = stations[stations.length - 1].along;
    if (length < 12) continue;

    const template = ROAD_TEMPLATES[road.templateId] || ROAD_TEMPLATES.local;
    const halfWidth = road.width / 2;
    const edges = sidewalkEdges(template, halfWidth);
    if (edges.leftEdge === null || edges.rightEdge === null) continue;

    const prng = createPrng(deriveSeed(seed, `road-${road.id}`));
    const margin =
      Math.max(
        halfWidth,
        maxHalfWidth.get(road.from) || halfWidth,
        maxHalfWidth.get(road.to) || halfWidth
      ) + cfg.junctionClearance;
    const usable = length - margin * 2;
    if (usable <= 0) continue;

    // ---- 行道树 ----
    const leftOffset = edges.leftEdge - cfg.streetTreeCurbInset;
    const rightOffset = edges.rightEdge + cfg.streetTreeCurbInset;
    const sizeCfg =
      cfg.streetTreeHeight[road.level] || cfg.streetTreeHeight.local;
    // 相位随机但可复现：相邻路段的树列不会在节点处挤成一堆
    const phase = prng.range(0, cfg.streetTreeSpacing);

    for (let d = phase; d <= usable; d += cfg.streetTreeSpacing) {
      const along = margin + d;
      const station = sampleAlong(stations, along);

      for (const offset of [leftOffset, rightOffset]) {
        const x = station.x + station.nx * offset;
        const z = station.z + station.nz * offset;
        // 建筑探进人行道的位置不种树，宁可断一截也不要树穿墙
        if (isBlocked(x, z, 0.8)) {
          blocked.trees++;
          continue;
        }

        // 每棵树独立取种子：左右两侧的高矮与色相必须互不相关
        const treePrng = createPrng(
          deriveSeed(seed, `tree-${road.id}-${offset < 0 ? 'L' : 'R'}-${d.toFixed(1)}`)
        );
        const height = treePrng.range(sizeCfg.min, sizeCfg.max);
        trees.push({
          kind: 'street',
          roadId: road.id,
          x,
          y: station.y + SIDEWALK_LIFT,
          z,
          height,
          crownRadius: height * treePrng.range(0.3, 0.36),
          crownAspect: treePrng.range(1.05, 1.3),
          rotation: treePrng.range(0, Math.PI * 2),
          tint: pickTint(STREET_CROWN_COLORS, treePrng),
        });
      }
    }

    // ---- 路灯 ----
    const lightHeight = cfg.streetLightHeight[road.level] || cfg.streetLightHeight.local;
    const lightPrng = createPrng(deriveSeed(seed, `light-${road.id}`));
    const lightPhase = lightPrng.range(0, cfg.streetLightSpacing);
    let side = lightPrng.chance(0.5) ? 1 : -1;

    for (let d = lightPhase; d <= usable; d += cfg.streetLightSpacing) {
      const station = sampleAlong(stations, margin + d);

      const onRight = side > 0;
      const offset = onRight
        ? halfWidth - edges.rightWidth + cfg.streetLightCurbInset
        : -halfWidth + edges.leftWidth - cfg.streetLightCurbInset;

      // 灯臂几何沿 +X 建模，绕 Y 转 θ 后 +X 指向 (cosθ, −sinθ)
      // 灯臂要指向道路中心：左侧灯朝 +法线，右侧灯朝 −法线
      const dirX = station.nx * (onRight ? -1 : 1);
      const dirZ = station.nz * (onRight ? -1 : 1);

      const x = station.x + station.nx * offset;
      const z = station.z + station.nz * offset;
      if (isBlocked(x, z, 0.6)) {
        blocked.lights++;
        side = -side;
        continue;
      }

      lights.push({
        roadId: road.id,
        x,
        y: station.y + SIDEWALK_LIFT,
        z,
        height: lightHeight,
        rotation: Math.atan2(-dirZ, dirX),
      });

      side = -side;
    }
  }

  return { trees, lights };
}

/**
 * 公园树：只撒在绿地地块内
 * 抖动网格而不是纯随机：纯随机会出现空洞与局部过密，
 * 抖动网格保留了随机感，同时保证整块绿地都被均匀覆盖。
 */
function buildParkTrees({ lots, seed, cfg }) {
  const trees = [];

  for (const lot of lots) {
    if (lot.landUse !== 'G') continue;
    if (lot.area < cfg.minParkArea) continue;

    const inner = insetPolygon(lot.polygon, cfg.parkEdgeInset);
    if (area(inner) < cfg.minParkArea * 0.5) continue;

    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const p of inner) {
      if (p[0] < minX) minX = p[0];
      if (p[0] > maxX) maxX = p[0];
      if (p[1] < minZ) minZ = p[1];
      if (p[1] > maxZ) maxZ = p[1];
    }

    const prng = createPrng(deriveSeed(seed, `park-${lot.id}`));
    const spacing = cfg.parkTreeSpacing;
    const jitter = spacing * cfg.parkTreeJitter;
    const [lotX, lotZ] = centroid(lot.polygon);

    for (let z = minZ + spacing * 0.5; z <= maxZ; z += spacing) {
      for (let x = minX + spacing * 0.5; x <= maxX; x += spacing) {
        const px = x + prng.range(-jitter, jitter);
        const pz = z + prng.range(-jitter, jitter);
        if (!insideConvex(inner, px, pz)) continue;

        // 树太靠地块中心会显得像苗圃；高度按"离中心越远越矮"轻微变化
        const distanceFromCenter = Math.hypot(px - lotX, pz - lotZ);
        const height =
          prng.range(cfg.parkTreeHeight.min, cfg.parkTreeHeight.max) *
          (1 - Math.min(0.12, distanceFromCenter / 400));

        trees.push({
          kind: 'park',
          lotId: lot.id,
          x: px,
          y: lot.elevation + 0.02,
          z: pz,
          height,
          crownRadius: height * prng.range(0.34, 0.42),
          crownAspect: prng.range(1.0, 1.25),
          rotation: prng.range(0, Math.PI * 2),
          tint: pickTint(PARK_CROWN_COLORS, prng),
        });
      }
    }
  }

  return trees;
}

/**
 * @param {object} options
 * @param {Array} options.roads 三维道路（含 centerline / templateId / level / bridge）
 * @param {Array} options.lots  已写入 landUse 的地块
 * @param {Array} [options.buildings] 建筑（用于避让，允许轮廓探进人行道的位置不种树）
 * @param {number} [options.seed]
 * @param {object} [options.params]
 * @returns {{ trees: Array, lights: Array, stats: object }}
 */
export function buildVegetation({ roads, lots, buildings = [], seed = 1, params = {} }) {
  const cfg = { ...DEFAULT_VEGETATION_PARAMS, ...params };
  const isBlocked = createBuildingFilter(buildings);
  const blocked = { trees: 0, lights: 0 };

  const roadside = buildRoadside({ roads, seed, cfg, isBlocked, blocked });
  const parkTrees = buildParkTrees({ lots, seed, cfg });

  const trees = [...roadside.trees, ...parkTrees];
  const streetTreeCount = roadside.trees.length;

  return {
    trees,
    lights: roadside.lights,
    stats: {
      treeCount: trees.length,
      streetTreeCount,
      parkTreeCount: parkTrees.length,
      streetLightCount: roadside.lights.length,
      // 被建筑挡掉的树位与灯位，HUD 不展示，但排查落位问题时需要
      blockedTreeCount: blocked.trees,
      blockedLightCount: blocked.lights,
    },
  };
}

export const VEGETATION_REAL_WORLD_NOTE =
  '行道树来自绿化施工图（树种、胸径、株距、树池），公园树来自景观点位图，路灯来自照明专项灯位图并校核照度与眩光；本页按株距 + 抖动网格 + 路口避让近似';
