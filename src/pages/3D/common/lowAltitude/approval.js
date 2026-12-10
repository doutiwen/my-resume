/**
 * 低空航路审批
 *
 * 第一版只做规划级的三条硬规则：
 *   1. 禁飞区：航路平面投影不得进入圆形净空区
 *   2. 航路冲突：不同起降点的航段水平间距小于安全间隔
 *   3. 航路失败：A* 找不到避障路径，直接驳回
 *
 * 同一起降点出发的共线航段不算冲突 —— 现实里靠时间间隔或高度层分离，
 * 第一版先用"同站豁免"避免把正常的汇聚航段全报成冲突。
 *
 * 定位是规划级仿真，不是空管系统：阈值与规则都是示意值。
 *
 * 零 three.js 依赖，可整体搬进 Worker。
 */

import { distancePointToSegment2D } from './geo.js';

/** 航路是否穿过禁飞区 */
function findNoFlyViolation(path, zone) {
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const distance = distancePointToSegment2D(zone.x, zone.z, a.x, a.z, b.x, b.z);
    if (distance < zone.radius) return { zone, distance };
  }
  return null;
}

/**
 * 两两检测不同起降点之间的航段冲突
 *
 * 航路高度跟随地形，但同一个平面位置上的地形高度相同，
 * 因此两条航路在同一位置的高度差为 0；水平距离足够判断冲突。
 * 垂直升降段水平长度接近 0，不参与冲突统计。
 *
 * @returns {Array<{a:string,b:string,distance:number}>}
 */
function findConflicts(routes, separation) {
  const conflicts = [];
  const segments = routes.map((route) => {
    const list = [];
    for (let i = 1; i < route.path.length; i++) {
      const a = route.path[i - 1];
      const b = route.path[i];
      if (Math.hypot(b.x - a.x, b.z - a.z) > 2) list.push({ a, b });
    }
    return list;
  });

  for (let i = 0; i < routes.length; i++) {
    for (let j = i + 1; j < routes.length; j++) {
      if (routes[i].stationId === routes[j].stationId) continue;

      let closest = Infinity;
      for (const first of segments[i]) {
        for (const second of segments[j]) {
          // 线段最短距离：相交为 0，否则取四个端点-线段距离的最小值
          const distance = Math.min(
            distancePointToSegment2D(first.a.x, first.a.z, second.a.x, second.a.z, second.b.x, second.b.z),
            distancePointToSegment2D(first.b.x, first.b.z, second.a.x, second.a.z, second.b.x, second.b.z),
            distancePointToSegment2D(second.a.x, second.a.z, first.a.x, first.a.z, first.b.x, first.b.z),
            distancePointToSegment2D(second.b.x, second.b.z, first.a.x, first.a.z, first.b.x, first.b.z)
          );
          if (distance < closest) closest = distance;
          if (closest === 0) break;
        }
      }

      if (closest < separation) {
        conflicts.push({
          a: routes[i].id,
          b: routes[j].id,
          distance: closest,
        });
      }
    }
  }

  return conflicts;
}

/**
 * 审批整张网络
 * @param {object} params
 * @param {Array} params.routes 航路
 * @param {Array} params.noFlyZones 禁飞区
 * @param {number} params.separation 安全间隔（米）
 */
export function evaluateNetwork({ routes, noFlyZones = [], separation = 25 }) {
  const issues = [];
  const rejected = new Set();
  const warned = new Set();

  for (const route of routes) {
    if (!route.path || route.path.length < 2) {
      rejected.add(route.id);
      issues.push({
        level: 'error',
        routeId: route.id,
        message: `需求点 ${route.demandId} 无法生成避障航路`,
      });
      continue;
    }

    for (const zone of noFlyZones) {
      const violation = findNoFlyViolation(route.path, zone);
      if (violation) {
        rejected.add(route.id);
        issues.push({
          level: 'error',
          routeId: route.id,
          message: `航路穿越禁飞区「${zone.name}」，最近距离 ${violation.distance.toFixed(1)}m`,
        });
        break;
      }
    }
  }

  const usableRoutes = routes.filter((route) => route.path && route.path.length >= 2);
  const conflicts = findConflicts(usableRoutes, separation);
  for (const conflict of conflicts) {
    warned.add(conflict.a);
    warned.add(conflict.b);
  }

  for (const conflict of conflicts) {
    issues.push({
      level: 'warning',
      routeIds: [conflict.a, conflict.b],
      message: `航路 ${conflict.a} 与 ${conflict.b} 水平间距 ${conflict.distance.toFixed(
        1
      )}m，低于 ${separation}m 安全间隔`,
    });
  }

  for (const route of routes) {
    route.status = rejected.has(route.id)
      ? 'rejected'
      : warned.has(route.id)
        ? 'warning'
        : 'approved';
  }

  const rejectedCount = routes.filter((route) => route.status === 'rejected').length;
  const warningCount = routes.filter((route) => route.status === 'warning').length;
  const approvedCount = routes.length - rejectedCount - warningCount;

  const status = rejectedCount > 0 ? 'rejected' : warningCount > 0 ? 'conditional' : 'approved';

  // 错误排在警告前面，访客先看到不能飞的原因
  issues.sort((a, b) => (a.level === 'error' ? -1 : 1) - (b.level === 'error' ? -1 : 1));

  return {
    status,
    issues,
    conflicts,
    approvedCount,
    warningCount,
    rejectedCount,
  };
}
