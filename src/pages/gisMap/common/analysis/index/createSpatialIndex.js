/**
 * 空间索引统一工厂
 * 自动选择：纯点数据集用格网索引，含面/线要素用 R-tree
 * 索引只保存 bbox 与 id，几何对象留在调用方，便于序列化与复用
 */
import { bboxOf, normalize } from '../geo/normalize.js';
import { createGridIndex } from './gridIndex.js';
import { createRTree } from './rtree.js';

/** 单条输入 → 索引项；无法归一化时返回 null */
function toIndexItem(input, fallbackId) {
  const geometry = input?.geometry ?? input;
  if (!geometry || !geometry.type) return null;

  const normalized = normalize(geometry);
  if (!normalized) return null;

  // 优先用显式 id，其次用属性 id，最后退回下标
  const id = input?.id ?? input?.properties?.id ?? fallbackId;
  return { id, bbox: bboxOf(normalized) };
}

/**
 * 从几何集合提取索引项
 * 支持 FeatureCollection、Feature 数组、几何数组、单个几何
 */
export function extractIndexItems(input) {
  if (!input) return [];
  if (Array.isArray(input)) {
    return input.map((item, i) => toIndexItem(item, i)).filter(Boolean);
  }
  if (input.features) {
    return input.features.map((feature, i) => toIndexItem(feature, i)).filter(Boolean);
  }
  if (input.type) {
    return [toIndexItem(input, 0)].filter(Boolean);
  }
  return [];
}

/** 判断是否为纯点数据集 */
function isPointOnly(input) {
  const list = Array.isArray(input)
    ? input
    : input?.features
      ? input.features
      : input
        ? [input]
        : [];
  let hasGeometry = false;
  for (const item of list) {
    const geometry = item?.geometry ?? item;
    if (!geometry?.type) continue;
    hasGeometry = true;
    if (geometry.type !== 'Point' && geometry.type !== 'MultiPoint') return false;
  }
  return hasGeometry;
}

/**
 * 创建空间索引
 * @param {object|object[]} input 几何集合
 * @param {{ type?: 'auto'|'rtree'|'grid', targetCells?: number, maxEntries?: number, items?: Array }} options
 */
export function createSpatialIndex(input, options = {}) {
  const items = options.items ?? extractIndexItems(input);
  const requested = options.type ?? 'auto';
  const resolved = requested === 'auto' ? (isPointOnly(input) ? 'grid' : 'rtree') : requested;

  const index =
    resolved === 'grid' ? createGridIndex(items, options) : createRTree(items, options);

  // 标记实际采用的索引类型，便于上层展示与调试
  if (!index.kind) index.kind = resolved;
  return index;
}
