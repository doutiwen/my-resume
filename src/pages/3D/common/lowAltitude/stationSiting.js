/**
 * 低空起降点选址
 *
 * 候选来源：
 *   · 屋顶：占地够大、高度低于高度层（留出净空）的建筑屋顶
 *   · 地面：面积够大的公园/绿地
 *
 * 选址策略是第一版够用的"贪心最大覆盖"：
 *   每轮选一个能覆盖最多未覆盖需求权重的候选点，
 *   同时要求与已选起降点保持最小间距，避免全堆在市中心。
 *
 * 权宜：没有地价、噪声、消防、产权约束；真实项目里这些都会进入评分。
 *
 * 零 three.js 依赖，可整体搬进 Worker。
 */

import { centroid } from '../generator/polygon.js';
import { insideCircle } from './geo.js';

/** 屋顶候选的最小占地（㎡）。这座城的地块上限是 550㎡，不能用真实机场的量级 */
const MIN_ROOF_AREA = 160;
/** 地面候选的最小面积（㎡） */
const MIN_GROUND_AREA = 300;
/** 坪面高出屋面的安全余量（米） */
const PAD_HEIGHT = 1.5;
/** 两个起降点之间的最小间距（米） */
const MIN_STATION_SPACING = 260;

/**
 * 生成候选起降点
 * @param {object} city
 * @param {object} options
 * @param {number} options.layerAGL 离地高度
 * @param {number} options.clearance 与建筑顶面的最小垂直净空
 * @param {Array} options.noFlyZones 禁飞区
 */
export function createStationCandidates(city, { layerAGL, clearance, noFlyZones }) {
  const candidates = [];

  for (const building of city.buildings || []) {
    if ((building.footprintArea || building.width * building.depth) < MIN_ROOF_AREA) continue;

    const padY = building.baseY + building.height + PAD_HEIGHT;
    // 航路高度按该建筑所在地面算：坪面必须低于航路高度并留出净空
    const cruiseY =
      city.terrain.sampleHeight(building.center[0], building.center[1]) + layerAGL;
    if (padY + clearance > cruiseY) continue;
    if (noFlyZones.some((zone) => insideCircle(building.center[0], building.center[1], zone))) {
      continue;
    }

    candidates.push({
      x: building.center[0],
      z: building.center[1],
      padY,
      type: 'roof',
      buildingId: building.id,
      score: building.width * building.depth,
    });
  }

  for (const lot of city.lots || []) {
    if (lot.landUse !== 'G' || lot.area < MIN_GROUND_AREA) continue;
    const [x, z] = centroid(lot.polygon);
    const groundY = city.terrain.sampleHeight(x, z);
    if (noFlyZones.some((zone) => insideCircle(x, z, zone))) continue;
    candidates.push({
      x,
      z,
      padY: groundY + PAD_HEIGHT,
      type: 'ground',
      lotId: lot.id,
      score: lot.area * 0.6,
    });
  }

  return candidates;
}

/**
 * 贪心选出起降点
 * @param {object} city
 * @param {Array} demand createDemandPoints() 的产物
 * @param {object} options
 * @param {number} [options.count=3]
 * @param {number} [options.layerAGL=90]
 * @param {number} [options.clearance=12]
 * @param {number} [options.serviceRadius=650]
 * @param {Array} [options.noFlyZones=[]]
 */
export function selectStations(city, demand, options = {}) {
  const {
    count = 3,
    layerAGL = 90,
    clearance = 12,
    serviceRadius = 650,
    noFlyZones = [],
  } = options;

  const candidates = createStationCandidates(city, {
    layerAGL,
    clearance,
    noFlyZones,
  });

  // 极端情况下没有任何合格候选：退回中心地面站，保证网络还能跑
  if (candidates.length === 0) {
    const x = 0;
    const z = 0;
    return [
      {
        id: 'station-0',
        x,
        z,
        padY: city.terrain.sampleHeight(x, z) + PAD_HEIGHT,
        type: 'ground',
        score: 0,
        coverageWeight: 1,
        serviceRadius,
        fallback: true,
      },
    ];
  }

  const covered = new Uint8Array(demand.length);
  const stations = [];
  const remaining = candidates.slice();

  for (let round = 0; round < count; round++) {
    let best = null;
    let bestGain = -1;

    for (const candidate of remaining) {
      if (
        stations.some(
          (station) =>
            Math.hypot(station.x - candidate.x, station.z - candidate.z) <
            MIN_STATION_SPACING
        )
      ) {
        continue;
      }

      let gain = 0;
      for (let i = 0; i < demand.length; i++) {
        if (covered[i]) continue;
        const distance = Math.hypot(demand[i].x - candidate.x, demand[i].z - candidate.z);
        if (distance <= serviceRadius) gain += demand[i].weight;
      }

      if (gain > bestGain) {
        bestGain = gain;
        best = candidate;
      }
    }

    if (!best) break;

    stations.push({
      ...best,
      id: `station-${stations.length}`,
      coverageWeight: Math.max(0, bestGain),
      serviceRadius,
    });

    for (let i = 0; i < demand.length; i++) {
      const distance = Math.hypot(demand[i].x - best.x, demand[i].z - best.z);
      if (distance <= serviceRadius) covered[i] = 1;
    }

    const index = remaining.indexOf(best);
    if (index >= 0) remaining.splice(index, 1);
  }

  return stations;
}
