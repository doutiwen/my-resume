/**
 * 几何归一化与合法性校验
 * 约定：
 *   1. 外环逆时针（signedArea > 0），内环顺时针
 *   2. 所有环首尾闭合（最后一点与第一点重合）
 *   3. 归一化后不再包含零面积环与相邻重复点
 */
import { DEFAULT_TOLERANCE_DEG } from './constants.js';

/** 闭合环最小顶点数（含重复的首尾点） */
const MIN_RING_POINTS = 4;

/** 坐标是否为有限数值对 */
function isFinitePosition(p) {
  return Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]);
}

/** 按容差判断两点是否重合 */
export function samePoint(a, b, tolerance = DEFAULT_TOLERANCE_DEG) {
  return Math.abs(a[0] - b[0]) <= tolerance && Math.abs(a[1] - b[1]) <= tolerance;
}

/**
 * 环的平面有向面积（鞋带公式，单位：度²）
 * 仅用于判断环方向与剔除退化环，不用于面积统计（统计请用 geodesic.geodesicArea）
 */
export function signedArea(ring) {
  let sum = 0;
  for (let i = 0, n = ring.length; i < n; i += 1) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % n];
    sum += x1 * y2 - x2 * y1;
  }
  return sum / 2;
}

/** 去掉相邻重复点，返回“未闭合”形态，由调用方决定是否补闭合点 */
function dedupe(points, tolerance) {
  const out = [];
  for (const p of points) {
    if (!out.length || !samePoint(out[out.length - 1], p, tolerance)) {
      out.push([p[0], p[1]]);
    }
  }
  // 首尾重合时去掉尾部，统一交给后续步骤补闭合点
  while (out.length > 1 && samePoint(out[0], out[out.length - 1], tolerance)) out.pop();
  return out;
}

/** 归一化单个环并强制方向；退化为零面积时返回 null */
function normalizeRing(ring, expectCCW, tolerance) {
  if (!Array.isArray(ring)) return null;
  let pts = dedupe(ring.filter(isFinitePosition), tolerance);
  if (pts.length < 3) return null;

  const area = signedArea(pts);
  // 零面积环（含共线退化、8 字形抵消）没有参与运算的意义，直接丢弃
  if (Math.abs(area) <= 1e-15) return null;

  if (area > 0 !== expectCCW) pts = pts.slice().reverse();

  if (!samePoint(pts[0], pts[pts.length - 1], tolerance)) pts.push([...pts[0]]);

  return pts.length >= MIN_RING_POINTS ? pts : null;
}

/** 归一化多边形的环组：首个为外环，其余为洞 */
function normalizePolygonRings(rings, tolerance) {
  if (!Array.isArray(rings) || !rings.length) return [];
  const outer = normalizeRing(rings[0], true, tolerance);
  if (!outer) return [];
  const holes = [];
  for (let i = 1; i < rings.length; i += 1) {
    const hole = normalizeRing(rings[i], false, tolerance);
    if (hole) holes.push(hole);
  }
  return [outer, ...holes];
}

/**
 * 归一化几何
 * @param {object} geometry GeoJSON 几何，也兼容直接传入 Feature
 * @returns {object|null} 归一化后的几何；无法归一化时返回 null
 */
export function normalize(geometry, options = {}) {
  const tolerance = options.tolerance ?? DEFAULT_TOLERANCE_DEG;
  const g = geometry?.type === 'Feature' ? geometry.geometry : geometry;
  if (!g || !g.type || !Array.isArray(g.coordinates)) return null;

  switch (g.type) {
    case 'Point':
      return isFinitePosition(g.coordinates)
        ? { type: 'Point', coordinates: [g.coordinates[0], g.coordinates[1]] }
        : null;

    case 'MultiPoint': {
      const points = g.coordinates.filter(isFinitePosition).map((p) => [p[0], p[1]]);
      return points.length ? { type: 'MultiPoint', coordinates: points } : null;
    }

    case 'LineString': {
      const pts = dedupe(g.coordinates.filter(isFinitePosition), tolerance);
      return pts.length >= 2 ? { type: 'LineString', coordinates: pts } : null;
    }

    case 'MultiLineString': {
      const lines = g.coordinates
        .map((line) => dedupe(line.filter(isFinitePosition), tolerance))
        .filter((line) => line.length >= 2);
      return lines.length ? { type: 'MultiLineString', coordinates: lines } : null;
    }

    case 'Polygon': {
      const rings = normalizePolygonRings(g.coordinates, tolerance);
      return rings.length ? { type: 'Polygon', coordinates: rings } : null;
    }

    case 'MultiPolygon': {
      const polys = g.coordinates
        .map((poly) => normalizePolygonRings(poly, tolerance))
        .filter((poly) => poly.length > 0);
      return polys.length ? { type: 'MultiPolygon', coordinates: polys } : null;
    }

    default:
      return null;
  }
}

/** 仅修正环方向（不改动顶点本身） */
export function normalizeRings(polygon) {
  const g = normalize(polygon);
  return g || polygon;
}

/**
 * 顶点吸附到容差网格，消除浮点抖动
 * 注意：吸附后可能出现新的重合点，调用方后续应再跑一次 normalize
 */
export function snap(geometry, tolerance = DEFAULT_TOLERANCE_DEG) {
  if (!geometry || !tolerance) return geometry;
  const round = (v) => Math.round(v / tolerance) * tolerance;
  const coordinates = mapCoords(geometry.coordinates, geometry.type, ([x, y]) => [round(x), round(y)]);
  return { type: geometry.type, coordinates };
}

/** 按几何类型映射坐标 */
export function mapCoords(coords, type, fn) {
  switch (type) {
    case 'Point':
      return fn(coords);
    case 'MultiPoint':
    case 'LineString':
      return coords.map((p) => fn(p));
    case 'MultiLineString':
    case 'Polygon':
      return coords.map((ring) => ring.map((p) => fn(p)));
    case 'MultiPolygon':
      return coords.map((poly) => poly.map((ring) => ring.map((p) => fn(p))));
    default:
      return coords;
  }
}

/** 递归遍历任意嵌套层级的坐标对 */
function walkPositions(node, fn) {
  if (!Array.isArray(node)) return;
  if (typeof node[0] === 'number') {
    fn(node);
    return;
  }
  for (const child of node) walkPositions(child, fn);
}

/** 包围盒 [minX, minY, maxX, maxY]；无有效坐标时返回零盒 */
export function bboxOf(geometry) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const coords = geometry?.coordinates ?? geometry;
  walkPositions(coords, ([x, y]) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  });
  return Number.isFinite(minX) ? [minX, minY, maxX, maxY] : [0, 0, 0, 0];
}

/** 遍历多边形环，cb(ring, isOuter) */
export function forEachRing(geometry, cb) {
  if (!geometry || !geometry.coordinates) return;
  if (geometry.type === 'Polygon') {
    geometry.coordinates.forEach((ring, i) => cb(ring, i === 0));
  } else if (geometry.type === 'MultiPolygon') {
    geometry.coordinates.forEach((poly) => poly.forEach((ring, i) => cb(ring, i === 0)));
  }
}

/** 遍历所有线串（含多边形边界），cb(positions) */
export function forEachLine(geometry, cb) {
  if (!geometry || !geometry.coordinates) return;
  switch (geometry.type) {
    case 'LineString':
      cb(geometry.coordinates);
      break;
    case 'MultiLineString':
      geometry.coordinates.forEach(cb);
      break;
    case 'Polygon':
    case 'MultiPolygon':
      forEachRing(geometry, (ring) => cb(ring));
      break;
    default:
      break;
  }
}

/** 三点方向：>0 逆时针，<0 顺时针，=0 共线 */
function orientation(p, q, r) {
  return (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
}

/** 两条线段是否存在“真交叉”（忽略共享端点与共线贴合） */
function properlyIntersect(p1, p2, p3, p4) {
  const d1 = orientation(p3, p4, p1);
  const d2 = orientation(p3, p4, p2);
  const d3 = orientation(p1, p2, p3);
  const d4 = orientation(p1, p2, p4);
  return (
    ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) &&
    ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))
  );
}

/**
 * 几何合法性校验
 * @returns {{ valid: boolean, reason?: string }}
 */
export function isValid(geometry, tolerance = DEFAULT_TOLERANCE_DEG) {
  const g = normalize(geometry, { tolerance });
  if (!g) return { valid: false, reason: '几何为空或包含无效坐标' };

  const polygons = [];
  if (g.type === 'Polygon') polygons.push(g.coordinates);
  if (g.type === 'MultiPolygon') polygons.push(...g.coordinates);

  for (const poly of polygons) {
    for (const ring of poly) {
      if (!samePoint(ring[0], ring[ring.length - 1], tolerance)) {
        return { valid: false, reason: '环未闭合' };
      }
      if (ring.length < MIN_RING_POINTS) {
        return { valid: false, reason: '环顶点数不足' };
      }
      if (Math.abs(signedArea(ring)) <= 1e-15) {
        return { valid: false, reason: '环面积为零' };
      }
      // 自相交检测：跳过相邻边（共享端点不算交叉）
      const n = ring.length - 1;
      for (let i = 0; i < n; i += 1) {
        for (let j = i + 1; j < n; j += 1) {
          if (j === i + 1) continue;
          if (i === 0 && j === n - 1) continue;
          if (properlyIntersect(ring[i], ring[i + 1], ring[j], ring[j + 1])) {
            return { valid: false, reason: '环存在自相交' };
          }
        }
      }
    }
  }

  return { valid: true };
}
