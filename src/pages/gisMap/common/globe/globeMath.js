/**
 * 地球视图的展示量算（纯函数，不依赖 Cesium，便于单测）
 */
import { greatCircleDistance } from '../analysis/geo/geodesic.js';

/** 面积最大省份的柱体高度上限（米） */
export const MAX_COLUMN_HEIGHT = 500000;

/** 流向弧线默认分段数 */
export const ARC_SEGMENTS = 64;
/** 流向弧线的弧顶高度上下限（米）：高抛弧线要明显高出柱体 */
export const ARC_MIN_HEIGHT = 400000;
export const ARC_MAX_HEIGHT = 1400000;
/** 弧顶高度：基础抬升 + 按距离线性增加（米） */
const ARC_BASE_HEIGHT = 200000;
const ARC_HEIGHT_PER_KM = 500;

/**
 * 按面积计算柱体高度（米）
 * 用平方根压缩比例：小省份不会完全不可见，大省份也不会高得离谱
 */
export function columnHeightForArea(area, maxArea, maxHeight = MAX_COLUMN_HEIGHT) {
  if (!Number.isFinite(area) || area <= 0) return 0;
  if (!Number.isFinite(maxArea) || maxArea <= 0) return 0;
  return maxHeight * Math.sqrt(Math.min(1, area / maxArea));
}

/**
 * 生成两点之间的高抛流向弧线采样点
 * 高度用对称抛物线 4t(1-t)，两端更陡、弧顶更高，形成“抛出去”的形态
 * @param {[number, number]} from 起点 [lon, lat]
 * @param {[number, number]} to 终点 [lon, lat]
 * @param {{ segments?: number, minHeight?: number, maxHeight?: number }} [options]
 * @returns {Array<[number, number, number]>} 每个点 [lon, lat, height(米)]，两端高度为 0
 */
export function buildFlowArcPoints(from, to, options = {}) {
  const segments = options.segments ?? ARC_SEGMENTS;
  const minHeight = options.minHeight ?? ARC_MIN_HEIGHT;
  const maxHeight = options.maxHeight ?? ARC_MAX_HEIGHT;
  const distanceKm = greatCircleDistance(from, to) / 1000;
  const apexHeight = Math.min(
    maxHeight,
    Math.max(minHeight, ARC_BASE_HEIGHT + distanceKm * ARC_HEIGHT_PER_KM)
  );

  const points = [];
  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    points.push([
      from[0] + (to[0] - from[0]) * t,
      from[1] + (to[1] - from[1]) * t,
      apexHeight * 4 * t * (1 - t),
    ]);
  }
  return points;
}
