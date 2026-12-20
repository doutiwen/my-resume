/**
 * 用地选址合规预检链路构造
 * 一条预检任务 = [可选外扩安全距离] → 与核查图层求交 → 按占压类型聚合 → 规则判定。
 * 每个算子只做一件事，后一段的起点由前一段的结果决定，
 * 所以按段执行，段与段之间通过 run({ source }) 显式把中间结果传回 Worker。
 * 规则判定由 domain/compliance.js 在主线程完成，Worker 只负责空间运算。
 */
import { formatAreaHa, formatPercent } from '../../domain/format.js';

/** 可选外扩安全距离预设（米） */
export const SAFETY_DISTANCE_PRESETS = [10000, 20000, 50000, 100000, 200000];

/** 默认外扩安全距离：50 公里（仅在外扩开启时生效） */
export const DEFAULT_SAFETY_DISTANCE = 50000;

/** 默认聚合分组：占压目标要素的业务分类（耕地/永久基本农田/生态保护红线…） */
export const DEFAULT_GROUP_BY = 'overlay.category';

/**
 * 跨线程只传纯数据
 * 几何常常来自响应式对象，读到的是 Proxy；Proxy 无法被结构化克隆，
 * 所以过线程边界前统一摊平成 { type, coordinates }
 * @param {object} geometry GeoJSON 几何
 */
export function toPlainGeometry(geometry) {
  if (!geometry?.type) return geometry;
  return JSON.parse(JSON.stringify({ type: geometry.type, coordinates: geometry.coordinates }));
}

/**
 * 要素 → Worker 入参
 * 只保留算子需要的三个字段，减少结构化克隆的数据量
 */
export function toFeaturePayload(features = []) {
  return features.map((feature) => ({
    id: feature.id,
    geometry: toPlainGeometry(feature.geometry),
    properties: feature.properties ?? {},
  }));
}

/**
 * 外扩段（可选）：对拟用地范围按安全距离做测地缓冲
 * 关闭或距离无效时不产生步骤，链路直接进入叠加段
 * @param {{ enabled?: boolean, distance?: number }} options
 */
export function createBufferSteps({ enabled = false, distance = DEFAULT_SAFETY_DISTANCE } = {}) {
  if (!enabled) return [];
  const value = Number(distance);
  if (!Number.isFinite(value) || value <= 0) return [];
  return [{ op: 'buffer', params: { distance: value } }];
}

/**
 * 叠加段：拟用地范围（或外扩后的范围）与勾选的核查图层求交
 * 叠加目标层为勾选图层汇总后的要素，其 category 决定后续聚合分组
 * @param {{ targetFeatures?: Array }} options
 */
export function createOverlaySteps({ targetFeatures = [] } = {}) {
  const features = toFeaturePayload(targetFeatures);
  if (!features.length) return [];

  return [
    {
      op: 'overlay',
      params: { layer: { features, count: features.length }, operation: 'intersect' },
    },
  ];
}

/**
 * 智能避让段：用空间减法从拟用地范围中裁掉需要避让的图层
 * 输出剩余几何（可能为 MultiPolygon），供建议方案复检与比选
 * @param {{ targetFeatures?: Array }} options
 */
export function createDifferenceSteps({ targetFeatures = [] } = {}) {
  const features = toFeaturePayload(targetFeatures);
  if (!features.length) return [];

  return [
    {
      op: 'overlay',
      params: { layer: { features, count: features.length }, operation: 'difference' },
    },
  ];
}

/**
 * 聚合段：按占压类型汇总面积
 * @param {{ groupBy?: string, metrics?: string[] }} options
 */
export function createAggregateSteps({
  groupBy = DEFAULT_GROUP_BY,
  metrics = ['count', 'area'],
} = {}) {
  return [{ op: 'aggregate', params: { groupBy, metrics } }];
}

/** 千分位分组；不依赖 toLocaleString，避免不同运行时输出不一致 */
function groupThousands(value) {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** 面积可读化：统一用平方公里（地球符号化等旧模块复用） */
export function formatAreaKm2(squareMeters) {
  if (!Number.isFinite(squareMeters)) return '—';
  const km2 = squareMeters / 1e6;
  if (km2 >= 10000) return `${groupThousands(Math.round(km2))} km²`;
  if (km2 >= 100) return `${groupThousands(Number(km2.toFixed(0)))} km²`;
  return `${km2.toFixed(2)} km²`;
}

/** 耗时可读化 */
export function formatDuration(milliseconds) {
  if (!Number.isFinite(milliseconds) || milliseconds < 0) return '—';
  if (milliseconds < 1000) return `${Math.round(milliseconds)} ms`;
  return `${(milliseconds / 1000).toFixed(2)} s`;
}

/**
 * 预检占压统计表 → 展示行
 * 聚合算子已按面积降序排好，这里换算公顷与占比，过滤空面积碎片
 * 注意：各类型占压面积可能重叠，占比分别以预检范围面积为分母，不做加总
 * @param {Array<{ key: string, count: number, area?: number }>} rows
 * @param {number} analysisArea 预检范围面积（平方米）
 * @param {number} limit 最多展示行数
 */
export function summarizePreflightRows(rows = [], analysisArea = 0, limit = 12) {
  const total = Number(analysisArea) > 0 ? Number(analysisArea) : 0;
  const list = [];

  for (const row of rows ?? []) {
    const key = String(row?.key ?? '').trim();
    const area = Number(row?.area) || 0;
    if (!key || area <= 0) continue;
    const ratio = total > 0 ? area / total : 0;
    list.push({
      key,
      count: row.count ?? 0,
      area,
      areaText: formatAreaHa(area),
      ratio,
      ratioText: formatPercent(ratio),
    });
    if (list.length >= limit) break;
  }

  return list;
}
