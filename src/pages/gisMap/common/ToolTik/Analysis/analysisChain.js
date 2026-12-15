/**
 * 分析链构造
 * 一条分析任务 = 查询 → 缓冲 → 叠加 → 聚合。
 * 每个算子只做一件事，后一段的起点由前一段的结果决定，
 * 所以拆成三段执行，段与段之间通过 run({ source }) 显式把中间结果传回 Worker。
 */

/** 缓冲半径预设（米） */
export const BUFFER_PRESETS = [50000, 100000, 150000, 200000, 300000];

/** 默认缓冲半径：100 公里 */
export const DEFAULT_BUFFER_DISTANCE = 100000;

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
 * 第一段：查询 + 缓冲
 * 谓词用 contains 而不是 intersects：后者会把共享边界的相邻省一起命中，
 * 结果就不是「只缓冲选中的省」了
 * useSource=true 时直接缓冲传入的源（如绘制出来的面），不做省级查询
 * @param {{ selected: object|null, distance?: number, useSource?: boolean }} options
 */
export function createBufferSteps({ selected, distance = DEFAULT_BUFFER_DISTANCE, useSource = false } = {}) {
  if (!selected?.geometry) return [];

  if (useSource) {
    return [{ op: 'buffer', params: { distance } }];
  }

  return [
    {
      op: 'query',
      params: { geometry: toPlainGeometry(selected.geometry), predicate: 'contains' },
    },
    { op: 'buffer', params: { distance } },
  ];
}

/**
 * 第二段：缓冲面与省级面求交，得到被缓冲带覆盖的碎片
 * @param {{ bufferLayer: object|null }} options
 */
export function createOverlaySteps({ bufferLayer } = {}) {
  const features = toFeaturePayload(bufferLayer?.features ?? []);
  if (!features.length) return [];

  return [
    {
      op: 'overlay',
      params: { layer: { features, count: features.length }, operation: 'intersect' },
    },
  ];
}

/** 第三段：按被覆盖省分组统计覆盖面积 */
export function createAggregateSteps() {
  return [{ op: 'aggregate', params: { groupBy: 'subject.name', metrics: ['count', 'area'] } }];
}

/** 千分位分组；不依赖 toLocaleString，避免不同运行时输出不一致 */
function groupThousands(value) {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** 面积可读化：统一用平方公里 */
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
 * 统计表 → 展示行
 * 聚合算子已按面积降序排好，这里只做截断与占比换算
 * @param {Array<{key: string, count: number, area?: number}>} rows
 * @param {{area?: number}} totals
 * @param {number} limit
 */
export function summarizeRows(rows = [], totals = {}, limit = 8) {
  const totalArea = Number.isFinite(totals.area)
    ? totals.area
    : rows.reduce((sum, row) => sum + (row.area ?? 0), 0);

  return rows.slice(0, limit).map((row) => {
    const area = row.area ?? 0;
    return {
      key: String(row.key ?? '未分组'),
      count: row.count ?? 0,
      area,
      areaText: formatAreaKm2(area),
      percent: totalArea > 0 ? Math.round((area / totalArea) * 1000) / 10 : 0,
    };
  });
}
