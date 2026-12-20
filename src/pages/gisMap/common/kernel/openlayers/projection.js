/**
 * 投影适配
 * 约定：内核对外一律使用经纬度，视图投影只在本模块内部出现
 */
import { fromLonLat, toLonLat, transformExtent } from 'ol/proj.js';
import { ProjectionCode } from '../types.js';

/**
 * 是否为经纬度投影
 * CGCS2000（EPSG:4490）与 WGS 84（EPSG:4326）在经纬度数值上等价，
 * 都直接以度作为视图单位，不需要米制投影换算
 */
export function isGeographic(projection = ProjectionCode.EPSG_4326) {
  return projection === ProjectionCode.EPSG_4326 || projection === ProjectionCode.EPSG_4490;
}

/** 经纬度 → 视图坐标 */
export function lonLatToView(lonLat, projection = ProjectionCode.EPSG_4326) {
  if (!lonLat) return null;
  // 经纬度视图下经纬度即视图坐标，无需转换
  return isGeographic(projection) ? [lonLat[0], lonLat[1]] : fromLonLat(lonLat, projection);
}

/** 视图坐标 → 经纬度 */
export function viewToLonLat(coordinate, projection = ProjectionCode.EPSG_4326) {
  if (!coordinate) return null;
  return isGeographic(projection) ? [coordinate[0], coordinate[1]] : toLonLat(coordinate, projection);
}

/** 经纬度范围 → 视图范围 */
export function lonLatExtentToView(extent, projection = ProjectionCode.EPSG_4326) {
  if (!extent) return null;
  return isGeographic(projection) ? extent.slice() : transformExtent(extent, 'EPSG:4326', projection);
}

/** 视图范围 → 经纬度范围 */
export function viewExtentToLonLat(extent, projection = ProjectionCode.EPSG_4326) {
  if (!extent) return null;
  return isGeographic(projection) ? extent.slice() : transformExtent(extent, projection, 'EPSG:4326');
}
