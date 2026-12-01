/**
 * 布尔运算
 * 取舍：核心求解交给成熟库（多边形布尔运算的退化情况极多），
 *      自研部分集中在「预处理」与「快速排除」，这两处才是实际出错的地方。
 */
import intersectTurf from '@turf/intersect';
import differenceTurf from '@turf/difference';
import unionTurf from '@turf/union';
import * as unkinkModule from '@turf/unkink-polygon';
import { polygon as toTurfPolygon, multiPolygon as toTurfMultiPolygon, featureCollection } from '@turf/helpers';
import { DEFAULT_TOLERANCE_DEG } from './constants.js';
import { bboxOf, normalize, snap } from './normalize.js';
import { metersToDegree } from './spatialReference.js';

const unkinkPolygon = unkinkModule.unkinkPolygon || unkinkModule.default;

/** 我们的几何 → turf Feature */
function toTurf(geometry) {
  if (geometry.type === 'Polygon') {
    return toTurfPolygon(geometry.coordinates);
  }
  if (geometry.type === 'MultiPolygon') {
    return toTurfMultiPolygon(geometry.coordinates);
  }
  throw new Error(`布尔运算仅支持面要素，收到 ${geometry.type}`);
}

/** turf 结果 → 归一化几何；空结果统一返回 null（不返回退化线） */
function fromTurf(feature) {
  if (!feature) return null;
  const geom = feature.geometry || feature;
  if (!geom || !geom.coordinates) return null;
  return normalize({ type: geom.type, coordinates: geom.coordinates });
}

/** 自相交修复；失败时返回 null，由调用方保留原几何 */
function unkink(geometry) {
  try {
    const result = unkinkPolygon({
      type: 'Feature',
      properties: {},
      geometry: { type: geometry.type, coordinates: geometry.coordinates },
    });
    if (!result) return null;

    const geom = result.geometry;
    if (geom?.coordinates) return { type: geom.type, coordinates: geom.coordinates };

    // 可能返回 FeatureCollection，需要合并成 MultiPolygon
    const features = result.features || [];
    const polygons = [];
    for (const item of features) {
      if (item?.geometry?.type === 'Polygon') polygons.push(item.geometry.coordinates);
      else if (item?.geometry?.type === 'MultiPolygon') polygons.push(...item.geometry.coordinates);
    }
    return polygons.length ? { type: 'MultiPolygon', coordinates: polygons } : null;
  } catch {
    return null;
  }
}

/**
 * 布尔运算预处理流水线
 * 顺序：自相交修复 → 归一化 → 容差吸附 → 再归一化
 * @param {object} geometry
 * @param {{ tolerance?: number, unkink?: boolean, snap?: boolean }} options
 */
export function prepare(geometry, options = {}) {
  const tolerance = options.tolerance ?? DEFAULT_TOLERANCE_DEG;
  if (!geometry) return null;

  let g = geometry.type === 'Feature' ? geometry.geometry : geometry;
  if (!g || !g.coordinates) return null;

  if (options.unkink !== false && (g.type === 'Polygon' || g.type === 'MultiPolygon')) {
    g = unkink(g) || g;
  }

  g = normalize(g, { tolerance });
  if (!g) return null;

  if (options.snap !== false) {
    // 吸附后可能产生重合点，需要再归一化一次
    g = normalize(snap(g, tolerance), { tolerance });
  }
  return g;
}

/**
 * 二元运算通用封装
 * 注意 turf v7 的签名不一致：intersect 接收两个 Feature，
 * union / difference 接收 FeatureCollection
 */
function binaryOp(run, a, b, options) {
  const ga = prepare(a, options);
  const gb = prepare(b, options);
  if (!ga || !gb) return null;
  return fromTurf(run(toTurf(ga), toTurf(gb)));
}

/** 交集；无交集返回 null */
export function intersect(a, b, options = {}) {
  return binaryOp((fa, fb) => intersectTurf(fa, fb), a, b, options);
}

/** 差集；结果为空返回 null */
export function difference(a, b, options = {}) {
  return binaryOp((fa, fb) => differenceTurf(featureCollection([fa, fb])), a, b, options);
}

/** 并集；结果为空返回 null */
export function union(a, b, options = {}) {
  return binaryOp((fa, fb) => unionTurf(featureCollection([fa, fb])), a, b, options);
}

/** 按矩形裁剪 */
export function clipByRect(geometry, bbox, options = {}) {
  const [minX, minY, maxX, maxY] = bbox;
  const rect = {
    type: 'Polygon',
    coordinates: [
      [
        [minX, minY],
        [maxX, minY],
        [maxX, maxY],
        [minX, maxY],
        [minX, minY],
      ],
    ],
  };
  return intersect(geometry, rect, options);
}

/** 入参既可以是包围盒数组，也可以是几何 */
function toBBox(input) {
  if (Array.isArray(input) && input.length === 4 && input.every(Number.isFinite)) return input;
  return bboxOf(input);
}

/** 包围盒相交（O(1) 快速排除） */
export function fastIntersectRect(a, b, tolerance = 0) {
  const boxA = toBBox(a);
  const boxB = toBBox(b);
  return !(
    boxA[2] < boxB[0] - tolerance ||
    boxB[2] < boxA[0] - tolerance ||
    boxA[3] < boxB[1] - tolerance ||
    boxB[3] < boxA[1] - tolerance
  );
}

/**
 * 圆与几何的快速排除
 * 保守判定：返回 false 表示一定不相交；返回 true 只表示可能相交
 */
export function fastIntersectCircle(geometry, center, radiusMeters, tolerance = 0) {
  const box = toBBox(geometry);
  // 把米制半径换算成经纬度跨度，得到圆的外接矩形
  const dLat = metersToDegree(radiusMeters, center[1], 'lat');
  const dLon = metersToDegree(radiusMeters, center[1], 'lon');
  const circleBox = [center[0] - dLon, center[1] - dLat, center[0] + dLon, center[1] + dLat];
  return fastIntersectRect(box, circleBox, tolerance);
}
