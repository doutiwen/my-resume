/**
 * 数据集：归一化后的要素集合 + 空间索引
 * 与 Layer 的区别：Dataset 是一次加载、长期复用的静态数据，
 * Layer 是算子之间流动的中间结果
 */
import { normalize } from '../geo/normalize.js';
import { createSpatialIndex } from '../index/createSpatialIndex.js';
import { createLayer } from './layer.js';

/** 把各种输入形态展开成要素列表 */
function toFeatureList(input) {
  if (!input) return [];
  if (Array.isArray(input)) return input;
  if (input.features) return input.features;
  if (input.type) return [input];
  return [];
}

/**
 * 创建数据集
 * 几何不合法的要素不会静默丢弃，而是记录在 invalid 里
 */
export function createDataset(input, options = {}) {
  const list = toFeatureList(input);
  const features = [];
  const invalid = [];

  list.forEach((item, index) => {
    const raw = item.geometry ?? item;
    const id = item.id ?? item.properties?.id ?? index;
    const geometry = normalize(raw);

    if (!geometry) {
      invalid.push({ id, reason: '几何无效或为空' });
      return;
    }
    features.push({ id, geometry, properties: item.properties ?? {} });
  });

  const layer = createLayer(features);
  const byId = new Map(features.map((f) => [f.id, f]));

  const index = createSpatialIndex(
    features.map((f) => ({ id: f.id, geometry: f.geometry })),
    options
  );

  return {
    /** 有效要素数量 */
    get size() {
      return features.length;
    },
    /** 整体包围盒 */
    get bbox() {
      return layer.bbox;
    },
    /** 实际采用的索引类型 */
    get indexKind() {
      return index.kind;
    },
    features,
    invalid,
    index,

    /** 包围盒粗筛 */
    search(bbox) {
      return index.search(bbox);
    },

    /** 最邻近查询 */
    nearest(point, k = 1, maxDistance = Infinity) {
      return index.nearest(point, k, maxDistance);
    },

    /** 按 id 取要素 */
    getFeature(id) {
      return byId.get(id);
    },

    /** 转成 Layer，便于接入算子链 */
    toLayer() {
      return layer;
    },
  };
}
