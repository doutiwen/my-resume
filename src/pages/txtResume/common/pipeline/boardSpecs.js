/**
 * 牌面规格（世界单位尺寸与烘焙像素密度）
 *
 * 构建期烘焙与运行时 3D 几何共用这一份尺寸，避免两边改不同步。
 */
export const BOARD_SIZES = Object.freeze({
  entry: { width: 3, height: 1.3 },
  metric: { width: 0.96, height: 0.58 },
  terminal: { width: 2.4, height: 1.05 },
  ticket: { width: 0.44, height: 0.32 },
  capabilityMenu: { width: 1.05, height: 1.3 },
  capabilityDetail: { width: 1.95, height: 1.3 },
  skills: { width: 2.9, height: 1.3 },
});

// 主线站点按经历类型使用不同尺寸的展示牌
export const STATION_BOARD_STYLES = Object.freeze({
  work: { width: 2, height: 0.94, centerY: 2.44, pxPerUnit: 900 },
  project: { width: 2.7, height: 1.36, centerY: 2.3, pxPerUnit: 900 },
  edu: { width: 1.9, height: 0.86, centerY: 2.46, pxPerUnit: 900 },
});

export function getStationStyle(type) {
  return STATION_BOARD_STYLES[type] ?? STATION_BOARD_STYLES.work;
}

// 每世界单位烘焙多少像素：在最小 1080P 的到站机位下约 2 倍超采样
export const BOARD_PIXELS_PER_UNIT = Object.freeze({
  entry: 900,
  metric: 900,
  terminal: 900,
  ticket: 1100,
  capabilityMenu: 900,
  capabilityDetail: 900,
  skills: 900,
});

// 能力换乘厅双面板在小车上的横向排布（世界单位，菜单在左、详情在右）
export const CAPABILITY_PANEL_LAYOUT = Object.freeze({
  gap: 0.1,
  centerY: 2.5,
  menuZ: 1.025,
  detailZ: -0.575,
  totalWidth: 3.1,
});

export const ZONE_BOARD_CENTER_Y = Object.freeze({
  capability: 2.5,
  skills: 2.5,
});
