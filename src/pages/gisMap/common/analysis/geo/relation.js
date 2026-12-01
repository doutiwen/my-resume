/**
 * 空间关系与距离
 * 只实现实际用得到的组合（点-面、线-面、面-面），不追求完整 DE-9IM
 * 所有判定都显式接收容差，容差单位为「度」
 */
import { DEFAULT_TOLERANCE_DEG } from './constants.js';
import { bboxOf, forEachLine, normalize } from './normalize.js';
import { createLocalProjection } from './spatialReference.js';

const isPolygonal = (g) => g && (g.type === 'Polygon' || g.type === 'MultiPolygon');
const isPointLike = (g) => g && (g.type === 'Point' || g.type === 'MultiPoint');

/** 收集所有坐标点 */
function allPositions(geometry) {
  const out = [];
  const walk = (node) => {
    if (!Array.isArray(node)) return;
    if (typeof node[0] === 'number') {
      out.push([node[0], node[1]]);
      return;
    }
    node.forEach(walk);
  };
  walk(geometry?.coordinates);
  return out;
}

/** 收集线段；点要素退化为长度为 0 的线段 */
function collectSegments(geometry) {
  const segments = [];
  if (isPointLike(geometry)) {
    const points = geometry.type === 'Point' ? [geometry.coordinates] : geometry.coordinates;
    points.forEach((p) => segments.push([p, p]));
    return segments;
  }
  forEachLine(geometry, (positions) => {
    for (let i = 0; i < positions.length - 1; i += 1) {
      segments.push([positions[i], positions[i + 1]]);
    }
  });
  return segments;
}

/** 包围盒相交 */
export function bboxIntersects(a, b, tolerance = DEFAULT_TOLERANCE_DEG) {
  const boxA = Array.isArray(a) ? a : bboxOf(a);
  const boxB = Array.isArray(b) ? b : bboxOf(b);
  return !(
    boxA[2] < boxB[0] - tolerance ||
    boxB[2] < boxA[0] - tolerance ||
    boxA[3] < boxB[1] - tolerance ||
    boxB[3] < boxA[1] - tolerance
  );
}

/** 点是否落在线段上（按容差判断） */
export function pointOnSegment(p, a, b, tolerance = DEFAULT_TOLERANCE_DEG) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (length === 0) {
    return Math.abs(p[0] - a[0]) <= tolerance && Math.abs(p[1] - a[1]) <= tolerance;
  }
  const cross = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  // 叉积除以长度即点到直线的距离（度）
  if (Math.abs(cross) / length > tolerance) return false;
  const dot = (p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1]);
  return dot >= -tolerance && dot <= length * length + tolerance;
}

/**
 * 点与环的关系
 * @returns {true|false|'boundary'}
 */
export function pointInRing(point, ring, tolerance = DEFAULT_TOLERANCE_DEG) {
  // 先判边界，避免边界点被射线法随机判为内或外
  for (let i = 0; i < ring.length - 1; i += 1) {
    if (pointOnSegment(point, ring[i], ring[i + 1], tolerance)) return 'boundary';
  }

  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i, i += 1) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    const cross = yi > point[1] !== yj > point[1];
    if (cross && point[0] < ((xj - xi) * (point[1] - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

/** 点与多边形（含洞）的关系，支持 MultiPolygon */
export function pointInPolygon(point, polygon, tolerance = DEFAULT_TOLERANCE_DEG) {
  const g = normalize(polygon, { tolerance });
  if (!g) return false;

  let insideAny = false;
  const polys = g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : [];

  for (const rings of polys) {
    const outer = pointInRing(point, rings[0], tolerance);
    if (outer === 'boundary') return 'boundary';
    if (!outer) continue;

    let inHole = false;
    for (let i = 1; i < rings.length; i += 1) {
      const hole = pointInRing(point, rings[i], tolerance);
      if (hole === 'boundary') return 'boundary';
      if (hole) {
        inHole = true;
        break;
      }
    }
    if (!inHole) insideAny = true;
  }
  return insideAny;
}

/** 两条线段是否存在真交叉（忽略共线与共享端点） */
function segmentsCross(p1, p2, p3, p4) {
  const orient = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = orient(p3, p4, p1);
  const d2 = orient(p3, p4, p2);
  const d3 = orient(p1, p2, p3);
  const d4 = orient(p1, p2, p4);
  return (
    ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))
  );
}

/** 两组线段之间是否存在真交叉 */
function anySegmentCross(segsA, segsB) {
  for (const [a1, a2] of segsA) {
    for (const [b1, b2] of segsB) {
      if (segmentsCross(a1, a2, b1, b2)) return true;
    }
  }
  return false;
}

/** 点集与几何是否相交（点落在面内或线上） */
function pointsIntersect(points, geometry, tolerance) {
  const pointList = geometry.type === 'Point' ? [geometry.coordinates] : points;
  for (const p of pointList) {
    if (isPolygonal(geometry)) {
      if (pointInPolygon(p, geometry, tolerance) !== false) return true;
    } else {
      for (const [a, b] of collectSegments(geometry)) {
        if (pointOnSegment(p, a, b, tolerance)) return true;
      }
    }
  }
  return false;
}

/** 两个面是否相交（含边界接触） */
function polygonsIntersect(a, b, tolerance) {
  for (const p of allPositions(a)) {
    if (pointInPolygon(p, b, tolerance) !== false) return true;
  }
  for (const p of allPositions(b)) {
    if (pointInPolygon(p, a, tolerance) !== false) return true;
  }
  return anySegmentCross(collectSegments(a), collectSegments(b));
}

/**
 * 是否相交（含边界接触）
 */
export function intersects(a, b, tolerance = DEFAULT_TOLERANCE_DEG) {
  const ga = normalize(a, { tolerance });
  const gb = normalize(b, { tolerance });
  if (!ga || !gb) return false;
  if (!bboxIntersects(ga, gb, tolerance)) return false;

  if (isPolygonal(ga) && isPolygonal(gb)) return polygonsIntersect(ga, gb, tolerance);
  if (isPointLike(ga)) return pointsIntersect(ga.coordinates, gb, tolerance);
  if (isPointLike(gb)) return pointsIntersect(gb.coordinates, ga, tolerance);
  return anySegmentCross(collectSegments(ga), collectSegments(gb));
}

/**
 * a 是否包含 b（b 的顶点需全部在 a 内或边界上，且无真交叉）
 */
export function contains(a, b, tolerance = DEFAULT_TOLERANCE_DEG) {
  const ga = normalize(a, { tolerance });
  const gb = normalize(b, { tolerance });
  if (!ga || !gb || !isPolygonal(ga)) return false;
  if (!bboxIntersects(ga, gb, tolerance)) return false;

  for (const p of allPositions(gb)) {
    if (pointInPolygon(p, ga, tolerance) === false) return false;
  }
  return !anySegmentCross(collectSegments(ga), collectSegments(gb));
}

/** b 是否被 a 包含 */
export function within(a, b, tolerance = DEFAULT_TOLERANCE_DEG) {
  return contains(b, a, tolerance);
}

/**
 * 是否仅边界接触（相交但内部不重叠）
 */
export function touches(a, b, tolerance = DEFAULT_TOLERANCE_DEG) {
  if (!intersects(a, b, tolerance)) return false;
  const ga = normalize(a, { tolerance });
  const gb = normalize(b, { tolerance });
  if (!ga || !gb) return false;

  // 存在严格落在对方内部的顶点，说明内部重叠
  for (const p of allPositions(ga)) {
    if (isPolygonal(gb) && pointInPolygon(p, gb, tolerance) === true) return false;
  }
  for (const p of allPositions(gb)) {
    if (isPolygonal(ga) && pointInPolygon(p, ga, tolerance) === true) return false;
  }
  // 边存在真交叉也说明内部重叠
  return !anySegmentCross(collectSegments(ga), collectSegments(gb));
}

/** 点到线段的平面距离 */
function pointSegmentDistance(p, a, b) {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const lengthSq = abx * abx + aby * aby;
  let t = lengthSq ? ((p[0] - a[0]) * abx + (p[1] - a[1]) * aby) / lengthSq : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - (a[0] + abx * t), p[1] - (a[1] + aby * t));
}

/**
 * 两个几何的最小距离（米）
 * 做法：把两个几何一起投影到局部等距平面，在平面内求线段间最短距离，
 *      避免直接用经纬度欧氏距离带来的尺度失真
 */
export function distance(a, b) {
  const ga = normalize(a);
  const gb = normalize(b);
  if (!ga || !gb) return Infinity;

  const projection = createLocalProjection({
    type: 'MultiPoint',
    coordinates: [...allPositions(ga), ...allPositions(gb)],
  });

  const segsA = collectSegments(ga).map(([p, q]) => [projection.project(p), projection.project(q)]);
  const segsB = collectSegments(gb).map(([p, q]) => [projection.project(p), projection.project(q)]);

  let min = Infinity;
  for (const [a1, a2] of segsA) {
    for (const [b1, b2] of segsB) {
      if (segmentsCross(a1, a2, b1, b2)) return 0;
      const d = Math.min(
        pointSegmentDistance(a1, b1, b2),
        pointSegmentDistance(a2, b1, b2),
        pointSegmentDistance(b1, a1, a2),
        pointSegmentDistance(b2, a1, a2)
      );
      if (d < min) min = d;
    }
  }
  return min;
}
