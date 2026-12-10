/**
 * 低空事件演练
 *
 * 事件不是另一套仿真：它只给 createLowAltitudeNetwork 追加输入约束
 * （临时禁飞区 / 失效起降点），再走同一条确定性管线。
 * 这样"事件前 / 事件后"口径一致，diff 才可信，也便于单测。
 *
 * 位置选择是确定性的：挑受影响最大的位置，而不是随机落点。
 */

const DEFAULT_NFZ_RADIUS = 120;
const DEFAULT_HEIGHT_LIMIT_AGL = 90;

/** 航路水平投影上按里程取中点 */
function midpointOfRoute(path) {
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    total += Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z);
  }

  let acc = 0;
  for (let i = 1; i < path.length; i++) {
    const segment = Math.hypot(path[i].x - path[i - 1].x, path[i].z - path[i - 1].z);
    if (segment > 0 && acc + segment >= total / 2) {
      const t = (total / 2 - acc) / segment;
      return {
        x: path[i - 1].x + (path[i].x - path[i - 1].x) * t,
        z: path[i - 1].z + (path[i].z - path[i - 1].z) * t,
      };
    }
    acc += segment;
  }
  return { x: path[0].x, z: path[0].z };
}

/**
 * 找一个"切得断航路、但不罩住端点"的位置
 *
 * 事件区如果盖住需求点，那个需求就永远不可达，任何参数整改都没用。
 * 先要求与所有需求 / 起降点保持半径 + 40m 的余量，再取最长航路的中点；
 * 找不到就退回最长航路中点，接受"不可达"这一最坏情况。
 */
function findCutPoint(network, radius) {
  const endpoints = [...(network.demand || []), ...(network.stations || [])];
  const routes = [...(network.routes || [])]
    .filter((route) => route.path?.length > 1)
    .sort((a, b) => b.length - a.length);

  for (const route of routes) {
    const mid = midpointOfRoute(route.path);
    const clearance = endpoints.reduce(
      (nearest, point) => Math.min(nearest, Math.hypot(point.x - mid.x, point.z - mid.z)),
      Infinity
    );
    if (clearance > radius + 40) return mid;
  }

  return null;
}

/**
 * 临时禁飞区
 * 放在最长航路的中段：事件一定切到一条主航路，演练才有东西可看。
 */
export function createTemporaryNoFlyZone(network, city) {
  const routes = (network?.routes || []).filter((route) => route.path?.length > 1);
  if (!routes.length) return null;

  const cut = findCutPoint(network, DEFAULT_NFZ_RADIUS);
  const longest = routes.reduce((target, route) =>
    route.length > target.length ? route : target
  );
  const position = cut || longest.path[Math.floor(longest.path.length / 2)];

  return {
    id: 'incident-nfz',
    type: 'noFly',
    name: '临时禁飞区（演练）',
    x: position.x,
    z: position.z,
    groundY: city.terrain.sampleHeight(position.x, position.z),
    radius: DEFAULT_NFZ_RADIUS,
    reason: '应急演练：临时净空管制',
  };
}

/**
 * 起降点失效
 * 选服务航路最多的站：影响面最大，演练才有决策价值。
 */
export function createStationFailureIncident(network) {
  const counts = new Map();
  for (const route of network?.routes || []) {
    if (!route.stationId) continue;
    counts.set(route.stationId, (counts.get(route.stationId) || 0) + 1);
  }
  if (!counts.size) return null;

  let stationId = null;
  let busiest = -1;
  for (const [id, count] of counts) {
    if (count > busiest) {
      busiest = count;
      stationId = id;
    }
  }

  const index = (network.stations || []).findIndex((station) => station.id === stationId);
  return {
    id: 'incident-station',
    type: 'stationFailure',
    stationId,
    stationName: index >= 0 ? `S${index + 1}` : stationId,
    routeCount: busiest,
  };
}

/**
 * 临时限高区
 * 覆盖一个高权重需求点：限高生效时该点无法降落，覆盖率下降；
 * 升到上限以上后区域失效，覆盖恢复——让"换高度层"成为有效整改。
 *
 * 为什么不用航路中点：低层绕行通常比爬升更快，
 * 只有"限高导致需求不可达"才会让爬升成为真正的收益。
 */
export function createTemporaryAltitudeLimit(network, city) {
  const demands = network?.demand || [];
  if (!demands.length) return null;

  const target = demands.reduce((best, point) => (point.weight > best.weight ? point : best));

  return {
    id: 'incident-altitude',
    type: 'altitudeLimit',
    name: `临时限高区（≤${DEFAULT_HEIGHT_LIMIT_AGL}m）`,
    x: target.x,
    z: target.z,
    groundY: target.groundY ?? city.terrain.sampleHeight(target.x, target.z),
    radius: 80,
    maxAGL: DEFAULT_HEIGHT_LIMIT_AGL,
    demandId: target.id,
    reason: `应急演练：0–${DEFAULT_HEIGHT_LIMIT_AGL}m 临时限高，影响 ${target.id}`,
  };
}

/** 事件 → createLowAltitudeNetwork 的 incidents 入参 */
export function toIncidentOptions(incident) {
  if (!incident) return null;
  if (incident.type === 'noFly' || incident.type === 'altitudeLimit') {
    return { noFlyZones: [incident], failedStationIds: [] };
  }
  if (incident.type === 'stationFailure') {
    return { noFlyZones: [], failedStationIds: [incident.stationId] };
  }
  return null;
}

/**
 * 事件前后网络 diff
 *
 * 按 demandId 对齐：同一需求点的航路才算同一条业务线。
 * 状态变化优先于改线——"通过变驳回"比"绕远 40m"重要。
 */
export function diffNetworks(before, after) {
  if (!before?.routes || !after?.routes) return null;

  const beforeRoutes = new Map(before.routes.map((route) => [route.demandId, route]));
  const afterRoutes = new Map(after.routes.map((route) => [route.demandId, route]));

  const statusChanged = [];
  const rerouted = [];
  const added = [];
  const removed = [];
  let unchanged = 0;

  for (const [demandId, next] of afterRoutes) {
    const prev = beforeRoutes.get(demandId);
    if (!prev) {
      added.push(demandId);
      continue;
    }

    if (prev.status !== next.status) {
      statusChanged.push({ demandId, from: prev.status, to: next.status });
    } else if (
      prev.stationId !== next.stationId ||
      Math.abs((next.length || 0) - (prev.length || 0)) > 30
    ) {
      rerouted.push({
        demandId,
        fromStation: prev.stationId,
        toStation: next.stationId,
        fromLength: prev.length,
        toLength: next.length,
      });
    } else {
      unchanged++;
    }
  }

  for (const demandId of beforeRoutes.keys()) {
    if (!afterRoutes.has(demandId)) removed.push(demandId);
  }

  const parts = [];
  if (statusChanged.length) parts.push(`${statusChanged.length} 条状态变化`);
  if (rerouted.length) parts.push(`${rerouted.length} 条改线`);
  if (added.length) parts.push(`${added.length} 条新增`);
  if (removed.length) parts.push(`${removed.length} 条消失`);
  if (parts.length) parts.push(`${unchanged} 条不变`);

  return {
    statusChanged,
    rerouted,
    added,
    removed,
    unchanged,
    summary: parts.length ? parts.join(' · ') : '航路未变化',
    metricDeltas: {
      coverage: after.metrics.coverage - before.metrics.coverage,
      avgMinutes: after.metrics.avgMinutes - before.metrics.avgMinutes,
      p90Minutes: after.metrics.p90Minutes - before.metrics.p90Minutes,
      conflictCount: after.metrics.conflictCount - before.metrics.conflictCount,
      rejectedCount: after.approval.rejectedCount - before.approval.rejectedCount,
      passedRate: after.metrics.passedRate - before.metrics.passedRate,
    },
  };
}
