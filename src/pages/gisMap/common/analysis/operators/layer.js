/**
 * Layer 数据形态与索引缓存
 * Layer 是算子之间唯一传递的形态，保证每个算子只需关心「一批要素」
 */
import { bboxOf } from '../geo/normalize.js';
import { createSpatialIndex } from '../index/createSpatialIndex.js';

/** 索引缓存：挂在 Layer 对象上但用 WeakMap 存，避免污染数据本身 */
const indexCache = new WeakMap();

/** 由要素数组构建 Layer，同时算出整体包围盒 */
export function createLayer(features = []) {
  const list = (features || []).filter((f) => f && f.geometry);

  let bbox = [0, 0, 0, 0];
  if (list.length) {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const feature of list) {
      const box = bboxOf(feature.geometry);
      if (box[0] < minX) minX = box[0];
      if (box[1] < minY) minY = box[1];
      if (box[2] > maxX) maxX = box[2];
      if (box[3] > maxY) maxY = box[3];
    }
    bbox = [minX, minY, maxX, maxY];
  }

  return { features: list, count: list.length, bbox };
}

/**
 * 把任意入参归一成 Layer
 * 支持 Layer / Dataset / 要素数组 / 单个几何
 */
export function toLayer(input) {
  if (!input) return createLayer([]);
  if (Array.isArray(input)) return createLayer(input);
  // 已是 Layer（有 count 字段）
  if (input.features && input.count !== undefined) return input;
  // Dataset
  if (input.features) return createLayer(input.features);
  // 单个几何
  if (input.type) return createLayer([{ id: 0, geometry: input, properties: {} }]);
  return createLayer([]);
}

/** 懒建索引并缓存，同一 Layer 多次查询只建一次 */
export function ensureIndex(layer) {
  let index = indexCache.get(layer);
  if (!index) {
    index = createSpatialIndex(
      layer.features.map((f) => ({ id: f.id, geometry: f.geometry }))
    );
    indexCache.set(layer, index);
  }
  return index;
}

/** 为 Layer 生成 id → 要素 的对照表 */
export function buildFeatureMap(layer) {
  const map = new Map();
  for (const feature of layer.features) map.set(feature.id, feature);
  return map;
}
