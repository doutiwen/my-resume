/**
 * 叠加算子
 * 对主体 Layer 的每个要素，与目标 Layer 做面叠加
 * 三类操作共用同一套候选筛选：先用目标 Layer 的索引粗筛，再逐对做布尔运算
 */
import { bboxOf } from '../geo/normalize.js';
import { difference, intersect, union } from '../geo/boolean.js';
import { throwIfAborted } from './abort.js';
import { buildFeatureMap, createLayer, ensureIndex, toLayer } from './layer.js';

const OPERATIONS = { intersect, difference, union };

/**
 * @param {object} input 主体 Layer
 * @param {{
 *   layer: object,                                  // 目标 Layer
 *   operation?: 'intersect'|'difference'|'union',
 *   tolerance?: number
 * }} params
 * @param {{ signal?: AbortSignal }} context
 */
export function overlayOperator(input, params = {}, context = {}) {
  const subject = toLayer(input);
  const target = toLayer(params.layer);
  const operation = params.operation ?? 'intersect';
  const operationFn = OPERATIONS[operation];

  if (!operationFn) throw new Error(`未知的叠加方式: ${operation}`);

  const targetIndex = ensureIndex(target);
  const targetMap = buildFeatureMap(target);
  const tolerance = params.tolerance;

  const features = [];

  for (const subjectFeature of subject.features) {
    throwIfAborted(context.signal);

    // 目标 Layer 的索引粗筛，避免对每个主体要素全量遍历目标要素
    const candidateIds = targetIndex.search(bboxOf(subjectFeature.geometry));
    const candidates = [];
    for (const id of candidateIds) {
      const feature = targetMap.get(id);
      if (feature) candidates.push(feature);
    }

    if (operation === 'intersect') {
      for (const targetFeature of candidates) {
        throwIfAborted(context.signal);
        const geometry = intersect(subjectFeature.geometry, targetFeature.geometry, { tolerance });
        // 空结果不出要素，避免下游拿到零面积几何
        if (!geometry) continue;

        features.push({
          id: `${subjectFeature.id}::${targetFeature.id}`,
          geometry,
          properties: {
            subjectId: subjectFeature.id,
            overlayId: targetFeature.id,
            subject: subjectFeature.properties,
            overlay: targetFeature.properties,
          },
        });
      }
      continue;
    }

    // 差集与并集按「主体要素累加」的语义执行
    let accumulated = subjectFeature.geometry;
    for (const targetFeature of candidates) {
      throwIfAborted(context.signal);
      accumulated = operationFn(accumulated, targetFeature.geometry, { tolerance });
      if (!accumulated) break;
    }
    if (!accumulated) continue;

    features.push({
      id: subjectFeature.id,
      geometry: accumulated,
      properties: { ...subjectFeature.properties, subjectId: subjectFeature.id },
    });
  }

  return createLayer(features);
}
