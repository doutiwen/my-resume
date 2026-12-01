/**
 * 聚合算子
 * 按分组字段汇总要素，度量口径可选测地或平面
 * 这是唯一会改变数据形态的算子：Layer → 统计表
 */
import { geodesicArea, geodesicLength, planarArea, planarLength } from '../geo/geodesic.js';
import { throwIfAborted } from './abort.js';
import { toLayer } from './layer.js';

/** 按 'a.b.c' 取值 */
function getByPath(target, path) {
  if (!target || !path) return undefined;
  return path.split('.').reduce((acc, key) => (acc === null || acc === undefined ? undefined : acc[key]), target);
}

/**
 * 解析分组键
 * 先按完整路径在要素上找，找不到再退回要素属性里找，
 * 这样 'properties.name' 与 'overlay.name' 两种写法都可用
 */
function resolveKey(feature, groupBy) {
  if (typeof groupBy === 'function') return groupBy(feature);
  if (!groupBy) return 'total';

  const direct = getByPath(feature, groupBy);
  if (direct !== undefined && direct !== null) return direct;

  const fromProperties = getByPath(feature.properties, groupBy);
  return fromProperties === undefined || fromProperties === null ? '未分组' : fromProperties;
}

/**
 * @param {object} input Layer
 * @param {{
 *   groupBy?: string|Function,
 *   metrics?: Array<'count'|'area'|'length'>,
 *   measure?: 'geodesic'|'planar',
 *   sortBy?: string
 * }} params
 * @param {{ signal?: AbortSignal }} context
 * @returns {{ rows: object[], totals: object, count: number }}
 */
export function aggregateOperator(input, params = {}, context = {}) {
  const layer = toLayer(input);
  const metrics = params.metrics ?? ['count', 'area'];
  const measure = params.measure ?? 'geodesic';
  const areaOf = measure === 'planar' ? planarArea : geodesicArea;
  const lengthOf = measure === 'planar' ? planarLength : geodesicLength;

  const groups = new Map();

  for (const feature of layer.features) {
    throwIfAborted(context.signal);

    const key = resolveKey(feature, params.groupBy);
    let group = groups.get(key);
    if (!group) {
      group = { key, count: 0, area: 0, length: 0 };
      groups.set(key, group);
    }

    group.count += 1;
    if (metrics.includes('area')) group.area += areaOf(feature.geometry);
    if (metrics.includes('length')) group.length += lengthOf(feature.geometry);
  }

  const rows = [...groups.values()].map((group) => {
    const row = { key: group.key, count: group.count };
    if (metrics.includes('area')) row.area = group.area;
    if (metrics.includes('length')) row.length = group.length;
    return row;
  });

  // 默认按第一个非 count 度量降序，便于直接展示"面积最大的分组"
  const sortBy = params.sortBy ?? metrics.find((m) => m !== 'count');
  if (sortBy) {
    rows.sort((a, b) => (b[sortBy] ?? 0) - (a[sortBy] ?? 0));
  }

  const totals = { count: layer.count };
  if (metrics.includes('area')) totals.area = rows.reduce((sum, row) => sum + (row.area ?? 0), 0);
  if (metrics.includes('length')) totals.length = rows.reduce((sum, row) => sum + (row.length ?? 0), 0);

  return { rows, totals, count: layer.count };
}
