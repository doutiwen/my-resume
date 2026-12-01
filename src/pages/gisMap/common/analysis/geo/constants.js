/**
 * geo 层全局常量
 * 说明：采用球面近似（IUGG 平均半径）。与 WGS84 椭球相比，
 *      经向长度偏小约 0.11%、纬向偏大约 0.56%，该误差是选型成本，不是实现误差。
 */

/** 球面平均半径（米），用于测地长度 / 测地面积 */
export const EARTH_RADIUS = 6371008.8;

/** 赤道半径（米），用于局部等距投影的尺度基准 */
export const EARTH_RADIUS_EQ = 6378137;

export const DEG2RAD = Math.PI / 180;

export const RAD2DEG = 180 / Math.PI;

/** 默认几何容差（度），约 0.1 毫米 */
export const DEFAULT_TOLERANCE_DEG = 1e-9;

/** 默认简化容差（度），约 5 米 */
export const DEFAULT_SIMPLIFY_DEG = 5e-5;

/** 支持的坐标系元信息 */
export const CRS = {
  4490: { name: 'CGCS2000', geographic: true, unit: 'degree' },
  4326: { name: 'WGS84', geographic: true, unit: 'degree' },
  3857: { name: 'WebMercator', geographic: false, unit: 'meter' },
};
