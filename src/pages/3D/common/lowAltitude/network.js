/**
 * 低空物流网络编排
 *
 * 把需求、选址、空域、航路、审批、指标串成一条可复现的流水线。
 * 输出是纯数据，渲染层只消费，不反向修改。
 *
 * 第一版的场景闭环：
 *   需求点 → 起降点 → 单层避障航路 → 审批 → 指标
 * 事件演练通过 incidents 追加约束（临时禁飞区 / 限高区 / 失效站点），
 * 仍走同一条流水线，保证事件前后口径一致。
 * 仿真与渲染由上层负责，这里不碰 three。
 *
 * 零 three.js 依赖，可整体搬进 Worker。
 */

import { createDemandPoints } from './demand.js';
import { selectStations } from './stationSiting.js';
import { createAirspaceGrid } from './airspace.js';
import { planRoute, pathLength3D } from './routePlanner.js';
import { evaluateNetwork } from './approval.js';
import { computeMetrics } from './metrics.js';
import { insideCircle } from './geo.js';

export const DEFAULT_LOW_ALTITUDE_OPTIONS = {
  // 离地高度层（AGL，米）：航路跟随地形起伏
  layerAGL: 90,
  // 栅格边长与安全缓冲
  cellSize: 10,
  clearance: 12,
  buffer: 10,
  // 网络规模
  demandCount: 24,
  stationCount: 3,
  serviceRadius: 650,
  // 审批与时效
  separation: 25,
  cruiseSpeed: 15,
  verticalSpeed: 3,
  handlingSeconds: 90,
  maxMinutes: 15,
  // 事件演练：{ noFlyZones, failedStationIds }；null 表示常态网络
  incidents: null,
};

/**
 * 禁飞区：第一版围绕地标自动生成两个圆形净空区
 * 真实项目里来自机场净空图、军事/政务禁飞区、临时管制区。
 */
function createNoFlyZones(city) {
  const zones = [];
  const landmarks = (city.buildings || []).filter((building) => building.landmark).slice(0, 2);

  for (const building of landmarks) {
    zones.push({
      id: `nfz-${zones.length}`,
      name: `地标净空区 ${zones.length + 1}`,
      x: building.center[0],
      z: building.center[1],
      groundY: city.terrain.sampleHeight(building.center[0], building.center[1]),
      radius: 140,
      reason: '地标建筑净空保护（规划级示意）',
    });
  }

  if (zones.length === 0) {
    zones.push({
      id: 'nfz-0',
      name: '中心净空区',
      x: 0,
      z: 0,
      groundY: city.terrain.sampleHeight(0, 0),
      radius: 150,
      reason: '中心区净空保护（规划级示意）',
    });
  }

  return zones;
}

/** 去掉落在禁飞区里的需求点，避免一开始就注定被驳回 */
function filterDemand(demand, noFlyZones) {
  const kept = demand.filter(
    (point) => !noFlyZones.some((zone) => insideCircle(point.x, point.z, zone, 20))
  );
  const totalWeight = kept.reduce((sum, point) => sum + point.weight, 0) || 1;
  return kept.map((point) => ({ ...point, weight: point.weight / totalWeight }));
}

/** 时效 = 水平里程 / 巡航速度 + 升降高度 / 升降速度 + 固定装卸 */
function estimateDuration(path, options) {
  let horizontal = 0;
  let vertical = 0;

  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    vertical += Math.abs(b.y - a.y);
    horizontal += Math.hypot(b.x - a.x, b.z - a.z);
  }

  return (
    horizontal / options.cruiseSpeed +
    vertical / options.verticalSpeed +
    options.handlingSeconds
  );
}

/**
 * 生成一张低空物流网络
 * @param {object} city dataSource.generateTile() 的产物
 * @param {object} [options] 覆盖 DEFAULT_LOW_ALTITUDE_OPTIONS
 */
export function createLowAltitudeNetwork(city, options = {}) {
  const config = { ...DEFAULT_LOW_ALTITUDE_OPTIONS, ...options };
  const startedAt = performance.now();

  // 永久净空区只用于建网前过滤需求；事件区不参与过滤。
  // 否则临时禁飞区会把需求点直接抹掉，覆盖率分母变小，事件影响被低估。
  const baseNoFlyZones = createNoFlyZones(city);
  // 限高区只约束不高于 maxAGL 的高度层；飞到上限以上时该区不生效
  const incidentZones = (config.incidents?.noFlyZones || []).filter(
    (zone) => zone.maxAGL == null || config.layerAGL <= zone.maxAGL
  );

  const rawDemand = createDemandPoints(city, { maxPoints: config.demandCount });
  const demand = filterDemand(rawDemand, baseNoFlyZones);

  const noFlyZones = [...baseNoFlyZones, ...incidentZones];

  // 失效起降点在建网时就剔除：后续航路分配、冲突与指标都不该再看到它
  const failedStationIds = new Set(config.incidents?.failedStationIds || []);
  const stations = selectStations(city, demand, {
    count: config.stationCount,
    layerAGL: config.layerAGL,
    clearance: config.clearance,
    serviceRadius: config.serviceRadius,
    noFlyZones,
  }).filter((station) => !failedStationIds.has(station.id));

  const grid = createAirspaceGrid(city, {
    layerAGL: config.layerAGL,
    cellSize: config.cellSize,
    clearance: config.clearance,
    buffer: config.buffer,
    noFlyZones,
  });

  const routes = demand.map((point, index) => {
    // 第一版按直线距离分配最近的起降点；真实项目按综合成本（时间、拥堵、能耗）
    let station = null;
    let bestDistance = Infinity;
    for (const candidate of stations) {
      const distance = Math.hypot(candidate.x - point.x, candidate.z - point.z);
      if (distance < bestDistance) {
        bestDistance = distance;
        station = candidate;
      }
    }

    if (!station) {
      return {
        id: `route-${index}`,
        demandId: point.id,
        stationId: null,
        path: null,
        length: 0,
        durationSeconds: Infinity,
        status: 'rejected',
      };
    }

    const path = planRoute(
      grid,
      { x: station.x, z: station.z },
      { x: point.x, z: point.z },
      { padY: station.padY, groundY: point.groundY }
    );

    return {
      id: `route-${index}`,
      demandId: point.id,
      stationId: station.id,
      path,
      length: path ? pathLength3D(path) : 0,
      durationSeconds: path ? estimateDuration(path, config) : Infinity,
      status: 'pending',
    };
  });

  const approval = evaluateNetwork({
    routes,
    noFlyZones,
    separation: config.separation,
  });

  const metrics = computeMetrics({
    demand,
    stations,
    routes,
    approval,
    options: config,
  });

  return {
    demand,
    stations,
    routes,
    noFlyZones,
    approval,
    metrics,
    options: config,
    grid: {
      size: grid.size,
      cellSize: grid.cellSize,
      blockedRatio: grid.blockedRatio,
      blockedCells: grid.blockedCells,
    },
    elapsedMs: performance.now() - startedAt,
  };
}
