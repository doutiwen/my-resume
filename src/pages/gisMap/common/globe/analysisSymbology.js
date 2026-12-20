/**
 * 分析结果 3D 表达的符号化规则（纯函数，便于单测）
 * 分省配色、碎片柱高、缓冲体高度、标签摘要与生长动画缓动都在这里
 */
import { geodesicArea } from '../analysis/geo/geodesic.js';
import { formatAreaKm2 } from '../ToolTik/Analysis/analysisChain.js';
import { CONTROL_LAYERS, LAND_USE_CATEGORIES } from '../domain/landUse.js';
import { formatAreaHa } from '../domain/format.js';

/** 暖色板：与绿色避让边界等 3D 符号形成区分 */
export const ANALYSIS_COLORS = [
  '#f97316',
  '#ef4444',
  '#f59e0b',
  '#fb7185',
  '#dc2626',
  '#facc15',
  '#ea580c',
  '#f43f5e',
];

/** 覆盖碎片柱体：基础高度 + 按碎片面积平方根增加的高度（米） */
export const COVERAGE_COLUMN_BASE = 120000;
export const COVERAGE_COLUMN_RANGE = 480000;

/** 缓冲体高度上下限（米）与按缓冲距离折算的系数 */
export const BUFFER_HEIGHT_MIN = 30000;
export const BUFFER_HEIGHT_MAX = 120000;
const BUFFER_HEIGHT_PER_METER = 0.6;

/**
 * 为省份分配稳定颜色：按名称排序后循环取色，保证同名同色
 * @param {string[]} names
 * @param {string[]} colors
 * @returns {Map<string, string>}
 */
export function buildProvinceColorMap(names = [], colors = ANALYSIS_COLORS) {
  const palette = colors.length ? colors : ANALYSIS_COLORS;
  const unique = [
    ...new Set(names.filter((name) => name !== null && name !== undefined && name !== '').map(String)),
  ].sort();
  const map = new Map();
  unique.forEach((name, index) => map.set(name, palette[index % palette.length]));
  return map;
}

/** 覆盖碎片柱体高度（米） */
export function coverageColumnHeight(area, maxArea, options = {}) {
  const base = options.base ?? COVERAGE_COLUMN_BASE;
  const range = options.range ?? COVERAGE_COLUMN_RANGE;
  if (!Number.isFinite(area) || area <= 0) return 0;
  if (!Number.isFinite(maxArea) || maxArea <= 0) return base;
  return base + range * Math.sqrt(Math.min(1, area / maxArea));
}

/** 缓冲体高度（米）：按缓冲距离折算并钳制在上下限之间 */
export function bufferHeightForDistance(distance) {
  if (!Number.isFinite(distance) || distance <= 0) return BUFFER_HEIGHT_MIN;
  return Math.max(
    BUFFER_HEIGHT_MIN,
    Math.min(BUFFER_HEIGHT_MAX, distance * BUFFER_HEIGHT_PER_METER)
  );
}

/** 生长动画缓动：ease-out cubic */
export function easeOutCubic(t) {
  const x = Math.max(0, Math.min(1, t));
  return 1 - (1 - x) ** 3;
}

/**
 * 汇总覆盖碎片：面积、占比、分省颜色、柱高、顶部标签与 Top N 标记
 * @param {Array<{id: string|number, geometry: object, properties?: object}>} features
 * @param {{ labelLimit?: number }} [options]
 */
export function buildCoverageEntries(features = [], options = {}) {
  const labelLimit = options.labelLimit ?? 3;
  const areas = features.map((feature) => geodesicArea(feature.geometry));
  const totalArea = areas.reduce(
    (sum, area) => sum + (Number.isFinite(area) && area > 0 ? area : 0),
    0
  );
  const maxArea = Math.max(...areas.filter(Number.isFinite), 0);
  const names = features.map((feature) => feature.properties?.subject?.name ?? '未命名');
  const colorMap = buildProvinceColorMap(names);

  const entries = features.map((feature, index) => {
    const rawArea = areas[index];
    const area = Number.isFinite(rawArea) && rawArea > 0 ? rawArea : 0;
    const name = names[index];
    const percent = totalArea > 0 ? Math.round((area / totalArea) * 1000) / 10 : 0;
    const areaText = formatAreaKm2(area);
    return {
      id: String(feature.id ?? index),
      name,
      area,
      areaText,
      percent,
      color: colorMap.get(name) ?? ANALYSIS_COLORS[0],
      height: coverageColumnHeight(area, maxArea),
      label: `${name} ${areaText} · ${percent}%`,
    };
  });

  const topIds = new Set(
    entries
      .slice()
      .sort((a, b) => b.area - a.area)
      .slice(0, Math.max(0, labelLimit))
      .map((entry) => entry.id)
  );

  return { entries, totalArea, topIds };
}

/** 预检占压类型 → 地球配色：与二维地图、图例、业务字典保持同一口径 */
export function preflightColorOf(category) {
  return (
    LAND_USE_CATEGORIES[category]?.color ??
    CONTROL_LAYERS[category]?.color ??
    ANALYSIS_COLORS[0]
  );
}

/**
 * 合规预检结果 3D 符号化
 * 占压图斑按业务类型着色，柱高按图斑面积平方根拉伸，标签给出类型、面积与占比
 * @param {Array<{id?: string|number, geometry: object, properties?: object}>} features
 * @param {{ labelLimit?: number }} [options]
 */
export function buildPreflightEntries(features = [], options = {}) {
  const labelLimit = options.labelLimit ?? 3;
  const items = features.map((feature, index) => {
    const rawArea = geodesicArea(feature.geometry);
    const area = Number.isFinite(rawArea) && rawArea > 0 ? rawArea : 0;
    const overlay = feature.properties?.overlay ?? {};
    const category = overlay.category || overlay.layerName || '未分类';
    return { feature, index, area, category };
  });

  const totalArea = items.reduce((sum, item) => sum + item.area, 0);
  const maxArea = Math.max(...items.map((item) => item.area), 0);

  const entries = items.map(({ feature, index, area, category }) => {
    const percent = totalArea > 0 ? Math.round((area / totalArea) * 1000) / 10 : 0;
    const areaText = formatAreaHa(area);
    return {
      id: String(feature.id ?? index),
      name: category,
      category,
      area,
      areaText,
      percent,
      color: preflightColorOf(category),
      height: coverageColumnHeight(area, maxArea),
      label: `${category} ${areaText} · ${percent}%`,
    };
  });

  const topIds = new Set(
    entries
      .slice()
      .sort((a, b) => b.area - a.area)
      .slice(0, Math.max(0, labelLimit))
      .map((entry) => entry.id)
  );

  return { entries, totalArea, topIds };
}
