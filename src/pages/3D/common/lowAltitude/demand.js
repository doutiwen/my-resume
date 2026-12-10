/**
 * 低空配送需求点
 *
 * 权宜：没有真实订单数据，用"用地性质 × 地块面积"代理需求强度。
 *   商业（C）> 办公（B）> 居住（R），再乘面积。真实项目里这里接的是
 *   外卖/快递订单密度、人口栅格或 POI 热度。
 *
 * 空间分散：只按权重取前 N 个会让需求点全挤在市中心，
 *   所以先按 250m 网格每格取一个，再按权重补齐。
 *   这是"最大覆盖选址"里常见的预处理，避免设施全堆在一处。
 *
 * 零 three.js 依赖，可整体搬进 Worker。
 */

import { centroid } from '../generator/polygon.js';

/** 各类用地的需求权重：商业最高，居住略低 */
export const DEMAND_USE_WEIGHTS = {
  R: 0.8,
  C: 1.2,
  B: 1.0,
};

/** 低于该面积的地块不参与需求点（太小，放不下配送点） */
const MIN_LOT_AREA = 240;

/** 判定需求点是否落在建筑里时，向外留出的余量（米） */
const BUILDING_PADDING = 2;

/** 点是否在任意建筑的占地内 */
function insideAnyBuilding(buildings, x, z) {
  for (const building of buildings) {
    const dx = x - building.center[0];
    const dz = z - building.center[1];
    // 先用包围圆快速排除，避免每次都做三角函数
    const radius = Math.hypot(building.width, building.depth) / 2 + BUILDING_PADDING;
    if (dx * dx + dz * dz > radius * radius) continue;

    const cos = Math.cos(building.rotation);
    const sin = Math.sin(building.rotation);
    const localX = dx * cos - dz * sin;
    const localZ = dx * sin + dz * cos;
    if (
      Math.abs(localX) <= building.width / 2 + BUILDING_PADDING &&
      Math.abs(localZ) <= building.depth / 2 + BUILDING_PADDING
    ) {
      return true;
    }
  }
  return false;
}

/**
 * 在地块里找一个不在建筑内的落点
 * 优先质心，其次边中点，最后质心到边中点的三分点。
 * 找不到就退回质心——宁可垂直下降段穿过屋顶，也不要丢掉这个需求点。
 */
function pickLotPoint(lot, buildings) {
  const center = centroid(lot.polygon);
  const candidates = [center];

  for (let i = 0; i < lot.polygon.length; i++) {
    const a = lot.polygon[i];
    const b = lot.polygon[(i + 1) % lot.polygon.length];
    candidates.push([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
    candidates.push([
      (center[0] + a[0] + b[0]) / 3,
      (center[1] + a[1] + b[1]) / 3,
    ]);
  }

  for (const point of candidates) {
    if (!insideAnyBuilding(buildings, point[0], point[1])) return point;
  }
  return center;
}

/**
 * 生成需求点
 * @param {object} city dataSource.generateTile() 的产物
 * @param {object} [options]
 * @param {number} [options.maxPoints=24] 需求点上限
 * @param {number} [options.cellSize=250] 空间分散网格
 * @returns {Array} 需求点（weight 已归一化到 0~1）
 */
export function createDemandPoints(city, { maxPoints = 24, cellSize = 250 } = {}) {
  const lots = city.lots || [];
  const buildings = city.buildings || [];
  const halfSize = city.halfSize || 1000;

  const candidates = [];
  for (const lot of lots) {
    if (!DEMAND_USE_WEIGHTS[lot.landUse]) continue;
    if (lot.area < MIN_LOT_AREA) continue;

    const [x, z] = pickLotPoint(lot, buildings);
    const y = city.terrain.sampleHeight(x, z);
    candidates.push({
      lotId: lot.id,
      x,
      z,
      groundY: y,
      landUse: lot.landUse,
      area: lot.area,
      weight: lot.area * DEMAND_USE_WEIGHTS[lot.landUse],
    });
  }

  candidates.sort((a, b) => b.weight - a.weight);

  // 先在每个空间网格里取权重最高的一个
  const byCell = new Map();
  for (const item of candidates) {
    const key = `${Math.floor((item.x + halfSize) / cellSize)}:${Math.floor(
      (item.z + halfSize) / cellSize
    )}`;
    if (!byCell.has(key)) byCell.set(key, item);
  }

  const picked = [];
  for (const item of byCell.values()) {
    if (picked.length >= maxPoints) break;
    picked.push(item);
  }
  // 不够再按权重补齐
  if (picked.length < maxPoints) {
    for (const item of candidates) {
      if (picked.includes(item)) continue;
      picked.push(item);
      if (picked.length >= maxPoints) break;
    }
  }

  const totalWeight = picked.reduce((sum, item) => sum + item.weight, 0) || 1;

  return picked.map((item, index) => ({
    id: `demand-${index}`,
    ...item,
    weight: item.weight / totalWeight,
  }));
}
