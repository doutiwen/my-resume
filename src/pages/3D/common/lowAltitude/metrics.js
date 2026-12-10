/**
 * 低空网络指标
 *
 * 第一版只保留四个对外指标，避免 HUD 变成报表：
 *   覆盖率：时效内可送达的需求权重占比
 *   平均时效 / P90：按需求权重加权
 *   冲突数：不同起降点之间的航路冲突
 *   审批通过率：非驳回航路占比
 *
 * 权宜：时效 = 航路长度 / 巡航速度 + 垂直升降时间 + 固定装卸时间，
 *   没有排队、没有换电、没有天气。真实项目里接的是离散事件仿真。
 *
 * 零 three.js 依赖，可整体搬进 Worker。
 */

/**
 * @param {object} params
 * @param {Array} params.demand 需求点（weight 已归一化）
 * @param {Array} params.stations 起降点
 * @param {Array} params.routes 航路
 * @param {object} params.approval 审批结果
 * @param {object} params.options
 */
export function computeMetrics({ demand, stations, routes, approval, options }) {
  const maxSeconds = (options.maxMinutes ?? 15) * 60;
  const totalWeight = demand.reduce((sum, item) => sum + item.weight, 0) || 1;

  const served = [];
  for (const route of routes) {
    if (route.status === 'rejected') continue;
    if (!Number.isFinite(route.durationSeconds)) continue;
    if (route.durationSeconds > maxSeconds) continue;
    const point = demand.find((item) => item.id === route.demandId);
    if (!point) continue;
    served.push({ weight: point.weight, seconds: route.durationSeconds });
  }

  const servedWeight = served.reduce((sum, item) => sum + item.weight, 0);
  const coverage = servedWeight / totalWeight;

  let avgSeconds = 0;
  if (servedWeight > 0) {
    avgSeconds =
      served.reduce((sum, item) => sum + item.weight * item.seconds, 0) / servedWeight;
  }

  // 按权重累计到 90%
  const sorted = served.slice().sort((a, b) => a.seconds - b.seconds);
  let accumulated = 0;
  let p90Seconds = 0;
  for (const item of sorted) {
    accumulated += item.weight;
    p90Seconds = item.seconds;
    if (accumulated >= servedWeight * 0.9) break;
  }

  const routeCount = routes.length;
  const rejectedCount = approval.rejectedCount;
  const passedRate = routeCount > 0 ? (routeCount - rejectedCount) / routeCount : 0;

  return {
    coverage,
    avgMinutes: avgSeconds / 60,
    p90Minutes: p90Seconds / 60,
    conflictCount: approval.conflicts.length,
    passedRate,
    routeCount,
    servedCount: served.length,
    rejectedCount,
    stationCount: stations.length,
    demandCount: demand.length,
    maxMinutes: options.maxMinutes ?? 15,
  };
}
