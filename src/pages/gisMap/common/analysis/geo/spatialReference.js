/**
 * 坐标系元信息、度/米换算、局部等距投影
 * 不引入 proj4：只覆盖经纬度坐标系所需的度米换算与局部平面近似
 */
import { CRS, DEG2RAD, EARTH_RADIUS, RAD2DEG } from './constants.js';
import { bboxOf } from './normalize.js';

export { CRS };

/** 数值裁剪 */
function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v));
}

/** 是否为经纬度坐标系 */
export function isGeographic(wkid = 4490) {
  return CRS[wkid]?.geographic === true;
}

/** 1 度纬度的米数（球面下为常数，与纬度无关） */
export function metersPerDegreeLat() {
  return EARTH_RADIUS * DEG2RAD;
}

/** 指定纬度处 1 度经度的米数（随纬度递减） */
export function metersPerDegreeLon(latitude = 0) {
  return EARTH_RADIUS * DEG2RAD * Math.cos(clamp(latitude, -89.999999, 89.999999) * DEG2RAD);
}

/** 米 → 度；axis 决定用经向还是纬向尺度 */
export function metersToDegree(meters, latitude, axis = 'lat') {
  const perDegree = axis === 'lon' ? metersPerDegreeLon(latitude) : metersPerDegreeLat();
  return meters / perDegree;
}

/** 度 → 米 */
export function degreeToMeters(degrees, latitude, axis = 'lat') {
  const perDegree = axis === 'lon' ? metersPerDegreeLon(latitude) : metersPerDegreeLat();
  return degrees * perDegree;
}

/**
 * 米制容差换算成度
 * 取经向尺度（比纬向更小）以保证容差偏保守，宁可放宽也不误判
 */
export function metersToTolerance(meters, latitude = 0) {
  return meters / metersPerDegreeLon(latitude);
}

/**
 * 以几何包围盒中心建立方位等距投影（Azimuthal Equidistant）
 * 局部范围内距离、面积的失真极小，是测地缓冲的计算平面
 * @returns {{ project: Function, unproject: Function, center: [number, number] }}
 */
export function createLocalProjection(geometry) {
  const [minX, minY, maxX, maxY] = bboxOf(geometry);
  const lon0 = (minX + maxX) / 2;
  const lat0 = (minY + maxY) / 2;

  const phi1 = lat0 * DEG2RAD;
  const sinPhi1 = Math.sin(phi1);
  const cosPhi1 = Math.cos(phi1);

  /** 经纬度 → 平面（米） */
  function project([lon, lat]) {
    const phi = lat * DEG2RAD;
    const dLon = (lon - lon0) * DEG2RAD;
    const cosC = clamp(sinPhi1 * Math.sin(phi) + cosPhi1 * Math.cos(phi) * Math.cos(dLon), -1, 1);
    const c = Math.acos(cosC);
    // c 趋近 0 时 c/sin(c) 退化为 1，避免除零
    const k = c < 1e-12 ? 1 : c / Math.sin(c);
    return [
      EARTH_RADIUS * k * Math.cos(phi) * Math.sin(dLon),
      EARTH_RADIUS * k * (cosPhi1 * Math.sin(phi) - sinPhi1 * Math.cos(phi) * Math.cos(dLon)),
    ];
  }

  /** 平面（米） → 经纬度 */
  function unproject([x, y]) {
    const rho = Math.hypot(x, y);
    if (rho < 1e-9) return [lon0, lat0];
    const c = rho / EARTH_RADIUS;
    const sinC = Math.sin(c);
    const cosC = Math.cos(c);
    const phi = Math.asin(clamp(cosC * sinPhi1 + (y * sinC * cosPhi1) / rho, -1, 1));
    const lon =
      lon0 +
      Math.atan2(x * sinC, rho * cosPhi1 * cosC - y * sinPhi1 * sinC) * RAD2DEG;
    return [lon, phi * RAD2DEG];
  }

  return { project, unproject, center: [lon0, lat0] };
}

/**
 * 重投影
 * 目前只支持 4490 与 4326 之间转换：两者是基准差异，经纬度数值等价，不做位移
 */
export function transform(geometry, fromWkid = 4490, toWkid = 4490) {
  if (fromWkid === toWkid) return geometry;
  const pair = [fromWkid, toWkid];
  if (pair.includes(4490) && pair.includes(4326)) return geometry;
  throw new Error(`暂不支持 ${fromWkid} -> ${toWkid} 的重投影`);
}
