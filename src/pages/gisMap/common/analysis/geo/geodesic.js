/**
 * 测地长度 / 测地面积 / 测地缓冲
 * 双轨原则：每个度量同时给出平面值与测地值，便于对比与校验
 *   - 平面值：直接在经纬度上做欧氏运算，仅作对照，不可用于对外统计
 *   - 测地值：按球面计算，对外统计一律使用测地值
 */
import { DEG2RAD, DEFAULT_TOLERANCE_DEG, EARTH_RADIUS } from './constants.js';
import { bboxOf, forEachLine, mapCoords, normalize, signedArea } from './normalize.js';
import {
  createLocalProjection,
  metersPerDegreeLat,
  metersPerDegreeLon,
} from './spatialReference.js';

// ---------- 平面向量工具（局部投影平面内使用，单位：米） ----------
const vecSub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const vecAdd = (a, b) => [a[0] + b[0], a[1] + b[1]];
const vecScale = (a, k) => [a[0] * k, a[1] * k];
const vecUnit = (a) => {
  const len = Math.hypot(a[0], a[1]) || 1;
  return [a[0] / len, a[1] / len];
};

/** 大圆距离（米） */
export function greatCircleDistance(a, b) {
  const phi1 = a[1] * DEG2RAD;
  const phi2 = b[1] * DEG2RAD;
  const dPhi = (b[1] - a[1]) * DEG2RAD;
  const dLambda = (b[0] - a[0]) * DEG2RAD;
  const h =
    Math.sin(dPhi / 2) ** 2 +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLambda / 2) ** 2;
  return 2 * EARTH_RADIUS * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** 将经度差归一化到 (-π, π]，处理跨 180° 经线的情形 */
function normalizeDeltaLambda(delta) {
  let d = delta;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * 环的球面有向面积（平方米）
 * 公式：R²/2 * Σ Δλ(2 + sinφ1 + sinφ2)，要求环已闭合
 */
function ringSphericalArea(ring) {
  if (!ring || ring.length < 4) return 0;
  let total = 0;
  for (let i = 0; i < ring.length - 1; i += 1) {
    const lambda1 = ring[i][0] * DEG2RAD;
    const phi1 = ring[i][1] * DEG2RAD;
    const lambda2 = ring[i + 1][0] * DEG2RAD;
    const phi2 = ring[i + 1][1] * DEG2RAD;
    // 跨经线时取短弧，否则会出现巨大的伪面积
    const dLambda = normalizeDeltaLambda(lambda2 - lambda1);
    total += dLambda * (2 + Math.sin(phi1) + Math.sin(phi2));
  }
  return (total * EARTH_RADIUS * EARTH_RADIUS) / 2;
}

/** 单多边形面积：外环减去所有洞 */
function polygonArea(rings) {
  if (!rings || !rings.length) return 0;
  let area = Math.abs(ringSphericalArea(rings[0]));
  for (let i = 1; i < rings.length; i += 1) {
    area -= Math.abs(ringSphericalArea(rings[i]));
  }
  return Math.max(0, area);
}

/**
 * 测地面积（平方米），结果恒为非负
 * 点 / 线要素返回 0
 */
export function geodesicArea(geometry) {
  const g = normalize(geometry);
  if (!g) return 0;
  if (g.type === 'Polygon') return polygonArea(g.coordinates);
  if (g.type === 'MultiPolygon') {
    return g.coordinates.reduce((sum, poly) => sum + polygonArea(poly), 0);
  }
  return 0;
}

/** 测地长度（米）；面要素返回所有环的周长之和 */
export function geodesicLength(geometry) {
  const g = normalize(geometry);
  if (!g) return 0;
  let total = 0;
  forEachLine(g, (positions) => {
    for (let i = 0; i < positions.length - 1; i += 1) {
      total += greatCircleDistance(positions[i], positions[i + 1]);
    }
  });
  return total;
}

/** 平面长度（度），仅作对照 */
export function planarLength(geometry) {
  const g = normalize(geometry);
  if (!g) return 0;
  let total = 0;
  forEachLine(g, (positions) => {
    for (let i = 0; i < positions.length - 1; i += 1) {
      total += Math.hypot(
        positions[i + 1][0] - positions[i][0],
        positions[i + 1][1] - positions[i][1]
      );
    }
  });
  return total;
}

/** 平面面积（度²），仅作对照 */
export function planarArea(geometry) {
  const g = normalize(geometry);
  if (!g) return 0;
  let total = 0;
  if (g.type === 'Polygon') {
    total = planarPolygonArea(g.coordinates);
  } else if (g.type === 'MultiPolygon') {
    total = g.coordinates.reduce((sum, poly) => sum + planarPolygonArea(poly), 0);
  }
  return total;
}

function planarPolygonArea(rings) {
  if (!rings || !rings.length) return 0;
  let area = Math.abs(signedArea(rings[0]));
  for (let i = 1; i < rings.length; i += 1) area -= Math.abs(signedArea(rings[i]));
  return Math.max(0, area);
}

/**
 * 双轨度量：统计面板直接消费
 * 平面值需按包围盒中心纬度换算成米制近似，才能与测地值比较；
 * 这个换算本身就是「把球面当平面」的做法，deltaRatio 即两种算法的差距
 */
export function compareMetrics(geometry) {
  const g = normalize(geometry);
  if (!g) {
    return {
      length: { planarDeg: 0, planarMetersApprox: 0, geodesicMeters: 0, deltaRatio: 0 },
      area: { planarDeg2: 0, planarMeters2Approx: 0, geodesicMeters2: 0, deltaRatio: 0 },
    };
  }

  const bbox = bboxOf(g);
  const centerLat = (bbox[1] + bbox[3]) / 2;
  const lonScale = metersPerDegreeLon(centerLat);
  const latScale = metersPerDegreeLat();

  const planarDeg = planarLength(g);
  const geodesicMeters = geodesicLength(g);
  const planarDeg2 = planarArea(g);
  const geodesicMeters2 = geodesicArea(g);

  // 长度按经纬向尺度均值折算，面积按经纬向尺度乘积折算
  const planarMetersApprox = planarDeg * ((lonScale + latScale) / 2);
  const planarMeters2Approx = planarDeg2 * lonScale * latScale;

  return {
    length: {
      planarDeg,
      planarMetersApprox,
      geodesicMeters,
      deltaRatio: planarMetersApprox
        ? (geodesicMeters - planarMetersApprox) / planarMetersApprox
        : 0,
    },
    area: {
      planarDeg2,
      planarMeters2Approx,
      geodesicMeters2,
      deltaRatio: planarMeters2Approx
        ? (geodesicMeters2 - planarMeters2Approx) / planarMeters2Approx
        : 0,
    },
  };
}

// ---------- 缓冲：局部投影平面内完成 ----------

/** 采样圆弧：从 fromAngle 起，扫过 sweep 弧度 */
function arcSweep(center, radius, fromAngle, sweep, segments) {
  const steps = Math.max(2, Math.ceil((Math.abs(sweep) / (Math.PI * 2)) * segments));
  const points = [];
  for (let i = 0; i <= steps; i += 1) {
    const angle = fromAngle + (sweep * i) / steps;
    points.push([center[0] + radius * Math.cos(angle), center[1] + radius * Math.sin(angle)]);
  }
  return points;
}

/** 采样最短圆弧 */
function arcShortest(center, radius, fromAngle, toAngle, segments) {
  let delta = toAngle - fromAngle;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return arcSweep(center, radius, fromAngle, delta, segments);
}

/** 圆环（逆时针） */
function circleRing(center, radius, segments) {
  return arcSweep(center, radius, 0, Math.PI * 2, segments);
}

/**
 * 对逆时针环整体外扩（d > 0）或内缩（d < 0）
 * 凸角补圆弧；凹角直接连点，可能产生自相交，需交由布尔运算清理
 */
function offsetRing(ring, d, segments) {
  const pts = ring.slice(0, -1);
  const n = pts.length;
  if (n < 3) return ring.slice();

  const out = [];
  for (let i = 0; i < n; i += 1) {
    const prev = pts[(i - 1 + n) % n];
    const cur = pts[i];
    const next = pts[(i + 1) % n];
    const dirIn = vecUnit(vecSub(cur, prev));
    const dirOut = vecUnit(vecSub(next, cur));
    // 逆时针环的外侧 = 右手法向
    const pointIn = vecAdd(cur, vecScale([dirIn[1], -dirIn[0]], d));
    const pointOut = vecAdd(cur, vecScale([dirOut[1], -dirOut[0]], d));
    const cross = dirIn[0] * dirOut[1] - dirIn[1] * dirOut[0];

    if (cross > 1e-12) {
      // 凸角：补圆弧，保证外扩后仍是圆角
      const a0 = Math.atan2(pointIn[1] - cur[1], pointIn[0] - cur[0]);
      const a1 = Math.atan2(pointOut[1] - cur[1], pointOut[0] - cur[0]);
      out.push(...arcShortest(cur, Math.abs(d), a0, a1, segments));
    } else {
      out.push(pointIn, pointOut);
    }
  }
  out.push([...out[0]]);
  return out;
}

/** 开口折线的一侧偏移，side = 1 左侧、-1 右侧 */
function offsetSide(coords, radius, side, segments) {
  const out = [];
  for (let i = 0; i < coords.length; i += 1) {
    const cur = coords[i];
    const hasPrev = i > 0;
    const hasNext = i < coords.length - 1;
    const dirIn = hasPrev ? vecUnit(vecSub(cur, coords[i - 1])) : vecUnit(vecSub(coords[i + 1], cur));
    const dirOut = hasNext ? vecUnit(vecSub(coords[i + 1], cur)) : dirIn;
    // 左法向 = (-dy, dx)；右法向取反
    const normalIn = [-dirIn[1] * side, dirIn[0] * side];
    const normalOut = [-dirOut[1] * side, dirOut[0] * side];

    if (hasPrev && hasNext) {
      const cross = dirIn[0] * dirOut[1] - dirIn[1] * dirOut[0];
      // 该侧处于转角外侧时才需要补圆弧
      const needArc = side === 1 ? cross < -1e-12 : cross > 1e-12;
      if (needArc) {
        const pointIn = vecAdd(cur, vecScale(normalIn, radius));
        const pointOut = vecAdd(cur, vecScale(normalOut, radius));
        const a0 = Math.atan2(pointIn[1] - cur[1], pointIn[0] - cur[0]);
        const a1 = Math.atan2(pointOut[1] - cur[1], pointOut[0] - cur[0]);
        out.push(...arcShortest(cur, radius, a0, a1, segments));
        continue;
      }
    }
    out.push(vecAdd(cur, vecScale(normalIn, radius)));
  }
  return out;
}

/** 折线的胶囊缓冲环 */
function capsuleRing(coords, radius, segments) {
  if (coords.length < 2) return circleRing(coords[0], radius, segments);

  const left = offsetSide(coords, radius, 1, segments);
  const right = offsetSide(coords, radius, -1, segments);

  // 终点半圆：从左偏移绕行进方向转到右偏移
  const endPoint = coords[coords.length - 1];
  const endDir = vecUnit(vecSub(endPoint, coords[coords.length - 2]));
  const endAngle = Math.atan2(endDir[1], endDir[0]);
  const endCap = arcSweep(endPoint, radius, endAngle + Math.PI / 2, -Math.PI, segments);

  // 起点半圆：从右偏移绕反行进方向转到左偏移
  const startPoint = coords[0];
  const startDir = vecUnit(vecSub(startPoint, coords[1]));
  const startAngle = Math.atan2(startDir[1], startDir[0]);
  const startCap = arcSweep(startPoint, radius, startAngle - Math.PI / 2, -Math.PI, segments);

  const ring = [...left, ...endCap, ...right.slice().reverse(), ...startCap];
  ring.push([...ring[0]]);
  return ring;
}

/** 多边形环组缓冲：外环外扩、洞内缩 */
function offsetPolygonRings(rings, distance, segments) {
  const outer = offsetRing(rings[0], distance, segments);
  const holes = rings.slice(1).map((hole) => {
    // 洞环归一化后是顺时针，先转逆时针再内缩，最后转回顺时针
    const ccw = hole.slice().reverse();
    const shrunk = offsetRing(ccw, -distance, segments);
    return shrunk.slice().reverse();
  });
  return [outer, ...holes];
}

/** 投影平面内的缓冲 */
function planarBuffer(geometry, distance, segments) {
  switch (geometry.type) {
    case 'Point':
      return { type: 'Polygon', coordinates: [circleRing(geometry.coordinates, distance, segments)] };
    case 'MultiPoint':
      return {
        type: 'MultiPolygon',
        coordinates: geometry.coordinates.map((p) => [circleRing(p, distance, segments)]),
      };
    case 'LineString':
      return { type: 'Polygon', coordinates: [capsuleRing(geometry.coordinates, distance, segments)] };
    case 'MultiLineString':
      return {
        type: 'MultiPolygon',
        coordinates: geometry.coordinates.map((line) => [capsuleRing(line, distance, segments)]),
      };
    case 'Polygon':
      return { type: 'Polygon', coordinates: offsetPolygonRings(geometry.coordinates, distance, segments) };
    case 'MultiPolygon':
      return {
        type: 'MultiPolygon',
        coordinates: geometry.coordinates.map((poly) => offsetPolygonRings(poly, distance, segments)),
      };
    default:
      return null;
  }
}

/**
 * 测地缓冲
 * 流程：经纬度 → 局部等距投影（米）→ 平面缓冲 → 反投影回经纬度
 * 这样缓冲出的圆在球面上才是真正的圆，而不是固定角度半径
 */
export function geodesicBuffer(geometry, distance, options = {}) {
  const segments = options.segments ?? 64;
  const tolerance = options.tolerance ?? DEFAULT_TOLERANCE_DEG;
  const g = normalize(geometry, { tolerance });
  if (!g) return null;
  // 距离为 0 时不改变几何，避免无意义的投影往返误差
  if (!distance) return g;

  const projection = createLocalProjection(g);
  const projected = {
    type: g.type,
    coordinates: mapCoords(g.coordinates, g.type, (p) => projection.project(p)),
  };

  const buffered = planarBuffer(projected, Math.abs(distance), segments);
  if (!buffered) return null;

  const unprojected = {
    type: buffered.type,
    coordinates: mapCoords(buffered.coordinates, buffered.type, (p) => projection.unproject(p)),
  };

  return normalize(unprojected, { tolerance });
}

/** 大地线终点：从 point 沿 bearingDeg 方向前进 distanceMeters */
export function destination(point, bearingDeg, distanceMeters) {
  const delta = distanceMeters / EARTH_RADIUS;
  const theta = bearingDeg * DEG2RAD;
  const phi1 = point[1] * DEG2RAD;
  const lambda1 = point[0] * DEG2RAD;

  const sinPhi2 =
    Math.sin(phi1) * Math.cos(delta) + Math.cos(phi1) * Math.sin(delta) * Math.cos(theta);
  const phi2 = Math.asin(Math.min(1, Math.max(-1, sinPhi2)));
  const lambda2 =
    lambda1 +
    Math.atan2(
      Math.sin(theta) * Math.sin(delta) * Math.cos(phi1),
      Math.cos(delta) - Math.sin(phi1) * sinPhi2
    );

  // 经度范围归一到 [-180, 180]
  let lon = lambda2 * (180 / Math.PI);
  while (lon > 180) lon -= 360;
  while (lon < -180) lon += 360;
  return [lon, phi2 * (180 / Math.PI)];
}

/** 初始方位角（度，0~360，正北为 0） */
export function bearing(from, to) {
  const phi1 = from[1] * DEG2RAD;
  const phi2 = to[1] * DEG2RAD;
  const dLambda = (to[0] - from[0]) * DEG2RAD;
  const y = Math.sin(dLambda) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) - Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLambda);
  return (Math.atan2(y, x) * (180 / Math.PI) + 360) % 360;
}

/** 长边加密：把长于 maxSegmentMeters 的线段拆分，供面积/缓冲使用 */
export function densify(geometry, maxSegmentMeters = 1000) {
  const g = normalize(geometry);
  if (!g) return null;

  const splitLine = (positions) => {
    const out = [positions[0]];
    for (let i = 0; i < positions.length - 1; i += 1) {
      const a = positions[i];
      const b = positions[i + 1];
      const dist = greatCircleDistance(a, b);
      const steps = Math.max(1, Math.ceil(dist / maxSegmentMeters));
      const brg = bearing(a, b);
      for (let s = 1; s <= steps; s += 1) {
        out.push(s === steps ? [b[0], b[1]] : destination(a, brg, (dist * s) / steps));
      }
    }
    return out;
  };

  switch (g.type) {
    case 'LineString':
      return { type: 'LineString', coordinates: splitLine(g.coordinates) };
    case 'MultiLineString':
      return { type: 'MultiLineString', coordinates: g.coordinates.map(splitLine) };
    case 'Polygon':
      return { type: 'Polygon', coordinates: g.coordinates.map(splitLine) };
    case 'MultiPolygon':
      return {
        type: 'MultiPolygon',
        coordinates: g.coordinates.map((poly) => poly.map(splitLine)),
      };
    default:
      return g;
  }
}
