/**
 * 测量计算与格式化
 * 长度、面积一律走 geo 层的测地算法，不依赖地图引擎
 */
import { geodesicArea, geodesicLength } from '../../analysis/geo/geodesic.js';

/** 长度格式化：短距离用米，长距离用公里 */
export function formatLength(meters) {
  if (!Number.isFinite(meters)) return '—';
  if (Math.abs(meters) < 1000) return `${meters.toFixed(1)} 米`;
  return `${(meters / 1000).toFixed(2)} 公里`;
}

/** 面积格式化：小面积用平方米，大面积用平方公里 */
export function formatArea(squareMeters) {
  if (!Number.isFinite(squareMeters)) return '—';
  if (Math.abs(squareMeters) < 1e6) return `${squareMeters.toFixed(0)} 平方米`;
  return `${(squareMeters / 1e6).toFixed(2)} 平方公里`;
}

/**
 * 计算测量结果
 * @param {'distance'|'area'} type
 * @param {object} geometry 经纬度几何
 */
export function measureGeometry(type, geometry) {
  if (type === 'area') {
    const area = geodesicArea(geometry);
    const perimeter = geodesicLength(geometry);
    return {
      type,
      area,
      perimeter,
      value: area,
      text: formatArea(area),
      detail: `周长 ${formatLength(perimeter)}`,
    };
  }

  const length = geodesicLength(geometry);
  return {
    type: 'distance',
    length,
    value: length,
    text: formatLength(length),
    detail: '',
  };
}
