/**
 * 简化与制图综合
 * 关键约束：拓扑保持（相邻面的公共边必须用同一套顶点），否则会出现缝隙或重叠
 */
import { DEFAULT_SIMPLIFY_DEG } from './constants.js';
import { forEachRing, normalize } from './normalize.js';
import { geodesicArea } from './geodesic.js';

/** 点到直线的垂距（在经纬度平面上计算，单位：度） */
function perpendicularDistance(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lengthSq = dx * dx + dy * dy;
  if (lengthSq === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lengthSq;
  return Math.hypot(p[0] - (a[0] + dx * t), p[1] - (a[1] + dy * t));
}

/** Douglas-Peucker 简化（保端点） */
function douglasPeucker(points, tolerance) {
  if (points.length <= 2) return points.slice();

  const first = points[0];
  const last = points[points.length - 1];
  let maxDistance = -1;
  let maxIndex = 0;

  for (let i = 1; i < points.length - 1; i += 1) {
    const d = perpendicularDistance(points[i], first, last);
    if (d > maxDistance) {
      maxDistance = d;
      maxIndex = i;
    }
  }

  if (maxDistance <= tolerance) return [first, last];

  const left = douglasPeucker(points.slice(0, maxIndex + 1), tolerance);
  const right = douglasPeucker(points.slice(maxIndex), tolerance);
  return [...left.slice(0, -1), ...right];
}

/**
 * 简化闭合环
 * 以「距首点最远的顶点」为分割点拆成两条弧分别简化，避免闭合环整体塌缩
 */
export function simplifyRing(ring, tolerance = DEFAULT_SIMPLIFY_DEG) {
  if (!Array.isArray(ring) || ring.length <= 4) return ring;

  const pts = ring.slice(0, -1);
  let farIndex = 1;
  let farDistance = -1;
  for (let i = 1; i < pts.length; i += 1) {
    const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]);
    if (d > farDistance) {
      farDistance = d;
      farIndex = i;
    }
  }
  if (farIndex <= 0 || farIndex >= pts.length - 1) return ring;

  const arc1 = douglasPeucker(pts.slice(0, farIndex + 1), tolerance);
  const arc2 = douglasPeucker([...pts.slice(farIndex), pts[0]], tolerance);
  let simplified = [...arc1.slice(0, -1), ...arc2.slice(0, -1)];

  // 保底：环至少需要 3 个不同顶点，否则退回原环
  if (simplified.length < 3) simplified = pts.slice();

  const closed = [...simplified, [...simplified[0]]];
  return closed;
}

/** 简化几何（不保证拓扑） */
export function simplifyGeometry(geometry, tolerance = DEFAULT_SIMPLIFY_DEG) {
  const g = normalize(geometry);
  if (!g) return null;

  switch (g.type) {
    case 'LineString':
      return { type: 'LineString', coordinates: douglasPeucker(g.coordinates, tolerance) };
    case 'MultiLineString':
      return {
        type: 'MultiLineString',
        coordinates: g.coordinates.map((line) => douglasPeucker(line, tolerance)),
      };
    case 'Polygon':
      return { type: 'Polygon', coordinates: g.coordinates.map((ring) => simplifyRing(ring, tolerance)) };
    case 'MultiPolygon':
      return {
        type: 'MultiPolygon',
        coordinates: g.coordinates.map((poly) => poly.map((ring) => simplifyRing(ring, tolerance))),
      };
    default:
      return g;
  }
}

/** 无向边 key，用于识别共享边 */
function edgeKey(a, b) {
  const ka = `${a[0]},${a[1]}`;
  const kb = `${b[0]},${b[1]}`;
  return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
}

/**
 * 简化一条共享弧，并按规范化方向缓存结果
 * 同一条弧在不同环里可能方向相反，必须复用同一份简化结果
 */
function simplifyRun(points, tolerance, cache) {
  if (points.length <= 2) return points.slice();

  const backward = points.slice().reverse();
  const keyOf = (list) => list.map((p) => `${p[0]},${p[1]}`).join('|');
  const forwardKey = keyOf(points);
  const backwardKey = keyOf(backward);
  const useForward = forwardKey <= backwardKey;
  const cacheKey = useForward ? forwardKey : backwardKey;

  let simplified = cache.get(cacheKey);
  if (!simplified) {
    simplified = douglasPeucker(useForward ? points : backward, tolerance);
    cache.set(cacheKey, simplified);
  }
  return useForward ? simplified : simplified.slice().reverse();
}

/** 重建单个环：连续共享边聚成弧，只简化一次 */
function rebuildRing(ring, tolerance, isShared, cache) {
  const pts = ring.slice(0, -1);
  const n = pts.length;
  const out = [];
  let i = 0;

  while (i < n) {
    if (isShared(pts[i], pts[(i + 1) % n])) {
      let j = i;
      while (j < n && isShared(pts[j % n], pts[(j + 1) % n])) j += 1;
      const run = [];
      for (let k = i; k <= j; k += 1) run.push(pts[k % n]);
      out.push(...simplifyRun(run, tolerance, cache));
      i = j;
      if (i >= n) break;
    } else {
      out.push(pts[i]);
      i += 1;
    }
  }

  if (!out.length) return ring;
  const closed = [...out, [...out[0]]];
  return closed.length >= 4 ? closed : ring;
}

/**
 * 拓扑保持简化
 * 流程：统计每条边的引用次数 → 引用次数 > 1 视为共享边 → 连续共享边聚成弧 → 每条弧只简化一次
 * @param {object[]} geometries 需要一起保持拓扑的几何集合
 */
export function simplifyTopology(geometries, tolerance = DEFAULT_SIMPLIFY_DEG) {
  const list = (geometries || []).map((g) => normalize(g)).filter(Boolean);
  if (!list.length) return [];

  const edgeCount = new Map();
  for (const g of list) {
    forEachRing(g, (ring) => {
      for (let i = 0; i < ring.length - 1; i += 1) {
        const key = edgeKey(ring[i], ring[i + 1]);
        edgeCount.set(key, (edgeCount.get(key) || 0) + 1);
      }
    });
  }
  const isShared = (a, b) => (edgeCount.get(edgeKey(a, b)) || 0) > 1;

  const cache = new Map();
  return list.map((g) => {
    if (g.type === 'Polygon') {
      return { type: 'Polygon', coordinates: g.coordinates.map((r) => rebuildRing(r, tolerance, isShared, cache)) };
    }
    if (g.type === 'MultiPolygon') {
      return {
        type: 'MultiPolygon',
        coordinates: g.coordinates.map((poly) =>
          poly.map((r) => rebuildRing(r, tolerance, isShared, cache))
        ),
      };
    }
    return g;
  });
}

/**
 * 剔除过小部件
 * 硬性要求：必须返回被丢弃清单，静默丢要素不可接受
 */
export function removeSmallParts(geometry, minArea = 0) {
  const g = normalize(geometry);
  if (!g) return { geometry: null, dropped: [] };

  if (g.type !== 'MultiPolygon') {
    const area = geodesicArea(g);
    if (area >= minArea) return { geometry: g, dropped: [] };
    return { geometry: null, dropped: [{ geometry: g, area }] };
  }

  const kept = [];
  const dropped = [];
  for (const poly of g.coordinates) {
    const item = { type: 'Polygon', coordinates: poly };
    const area = geodesicArea(item);
    if (area >= minArea) kept.push(poly);
    else dropped.push({ geometry: item, area });
  }

  return {
    geometry: kept.length ? { type: 'MultiPolygon', coordinates: kept } : null,
    dropped,
  };
}

/** Visvalingam 简化：按有效面积剔除顶点，用于与 DP 做效果对比 */
export function visvalingam(ring, ratio = 0.5) {
  if (!Array.isArray(ring) || ring.length <= 5) return ring;

  const pts = ring.slice(0, -1).map((p) => [...p]);
  const targetCount = Math.max(3, Math.round(pts.length * ratio));

  while (pts.length > targetCount) {
    let minAreaIndex = 1;
    let minArea = Infinity;
    for (let i = 1; i < pts.length - 1; i += 1) {
      const a = pts[i - 1];
      const b = pts[i];
      const c = pts[i + 1];
      const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
      if (area < minArea) {
        minArea = area;
        minAreaIndex = i;
      }
    }
    pts.splice(minAreaIndex, 1);
  }

  return [...pts, [...pts[0]]];
}
