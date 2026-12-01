/**
 * 空间查询算子
 * 流程：索引粗筛 → geo 层精确判定 → 输出命中要素
 * 这正是索引层存在的意义：把 O(n) 的精确判定压到候选集上
 */
import { bboxOf } from '../geo/normalize.js';
import { contains, intersects, touches, within } from '../geo/relation.js';
import { throwIfAborted } from './abort.js';
import { buildFeatureMap, createLayer, ensureIndex, toLayer } from './layer.js';

/** 谓词表；未识别的谓词退回相交判定 */
const PREDICATES = { intersects, within, contains, touches };

/**
 * @param {object} input Dataset / Layer
 * @param {{
 *   dataset?: object,           // 显式指定查询源，缺省则查询当前输入
 *   geometry?: object,          // 查询几何；缺省表示全量
 *   predicate?: 'intersects'|'within'|'contains'|'touches',
 *   limit?: number
 * }} params
 * @param {{ signal?: AbortSignal }} context
 */
export function queryOperator(input, params = {}, context = {}) {
  const source = params.dataset || input;
  const layer = toLayer(source);
  const predicate = PREDICATES[params.predicate] ?? intersects;
  const limit = params.limit ?? Infinity;
  const queryGeometry = params.geometry;
  const tolerance = params.tolerance;

  const index = source?.index || ensureIndex(layer);
  const featureMap = buildFeatureMap(layer);

  // 没有查询几何时退化为全量遍历，仍走同一套谓词逻辑
  const candidateIds = queryGeometry
    ? index.search(bboxOf(queryGeometry))
    : layer.features.map((f) => f.id);

  const hits = [];
  for (const id of candidateIds) {
    throwIfAborted(context.signal);
    const feature = featureMap.get(id);
    if (!feature) continue;
    if (queryGeometry && !predicate(feature.geometry, queryGeometry, tolerance)) continue;

    hits.push(feature);
    if (hits.length >= limit) break;
  }

  return createLayer(hits);
}
