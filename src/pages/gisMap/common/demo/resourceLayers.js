/**
 * 全国尺度自然资源演示数据装配
 * 粗粒度示意数据：现状地类、永久基本农田、生态保护红线、城镇开发边界与示例地块。
 * 只做归一化、面积计算与图层元数据整理，不引入地图引擎；
 * 配色与图例口径统一来自 domain/landUse.js。
 */
import rawLandUse from '../data/demo-landuse.json';
import rawFarmland from '../data/demo-farmland.json';
import rawEcoRedline from '../data/demo-eco-redline.json';
import rawUrbanBoundary from '../data/demo-urban-boundary.json';
import rawParcel from '../data/demo-parcel.json';
import rawParcelB from '../data/demo-parcel-b.json';
import { bboxOf, normalize } from '../analysis/geo/normalize.js';
import { geodesicArea } from '../analysis/geo/geodesic.js';
import {
  CONTROL_LAYERS,
  LAND_USE_CATEGORIES,
  PARCEL_STYLE,
} from '../domain/landUse.js';

/** 资源图层 id：与省级背景层、草图层的 id 区分开 */
export const RESOURCE_LAYER_IDS = {
  LAND_USE: 'resource:landuse',
  FARMLAND: 'resource:farmland',
  ECO_REDLINE: 'resource:eco-redline',
  URBAN_BOUNDARY: 'resource:urban-boundary',
  PARCEL: 'resource:parcel',
  /** 规划管控合成层（卷帘右侧对比用，后续阶段组装） */
  PLANNING: 'resource:planning',
};

/** 参与合规预检的核查图层；数组顺序即面板勾选顺序 */
export const CHECK_LAYERS = [
  { key: 'landuse', layerId: RESOURCE_LAYER_IDS.LAND_USE, name: '现状地类', defaultChecked: true },
  { key: 'farmland', layerId: RESOURCE_LAYER_IDS.FARMLAND, name: '永久基本农田', defaultChecked: true },
  { key: 'ecoRedline', layerId: RESOURCE_LAYER_IDS.ECO_REDLINE, name: '生态保护红线', defaultChecked: true },
  {
    key: 'urbanBoundary',
    layerId: RESOURCE_LAYER_IDS.URBAN_BOUNDARY,
    name: '城镇开发边界',
    defaultChecked: true,
  },
];

/** 归一化一组要素并补齐测地面积；结构性缺失的几何直接丢弃 */
function normalizeFeatures(collection, prefix) {
  const rawFeatures = collection?.features ?? [];
  const features = [];
  let seq = 0;

  for (const feature of rawFeatures) {
    const geometry = normalize(feature?.geometry);
    if (!geometry) continue;
    seq += 1;
    features.push({
      id: feature.id ?? `${prefix}-${seq}`,
      properties: {
        ...(feature.properties ?? {}),
        // 区域自身面积（平方米），示例地块会直接用到
        area: geodesicArea(geometry),
      },
      geometry,
    });
  }

  return features;
}

/** 合并全部专题图层与示例地块的经纬度包围盒 */
export function computeResourceExtent(data) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const groups = [data?.landuse, data?.farmland, data?.ecoRedline, data?.urbanBoundary];
  for (const group of groups) {
    for (const feature of group ?? []) {
      const box = bboxOf(feature.geometry);
      if (box[0] < minX) minX = box[0];
      if (box[1] < minY) minY = box[1];
      if (box[2] > maxX) maxX = box[2];
      if (box[3] > maxY) maxY = box[3];
    }
  }
  for (const parcel of [data?.parcel, data?.parcelB]) {
    if (!parcel) continue;
    const box = bboxOf(parcel.geometry);
    if (box[0] < minX) minX = box[0];
    if (box[1] < minY) minY = box[1];
    if (box[2] > maxX) maxX = box[2];
    if (box[3] > maxY) maxY = box[3];
  }

  return Number.isFinite(minX) ? [minX, minY, maxX, maxY] : null;
}

/**
 * 加载全部资源演示数据
 * 入参留出原始数据覆盖口，便于测试注入小数据集
 */
export function loadResourceLayers(raw = {}) {
  const landuse = normalizeFeatures(raw.landuse ?? rawLandUse, 'landuse');
  const farmland = normalizeFeatures(raw.farmland ?? rawFarmland, 'farmland');
  const ecoRedline = normalizeFeatures(raw.ecoRedline ?? rawEcoRedline, 'ecoRedline');
  const urbanBoundary = normalizeFeatures(raw.urbanBoundary ?? rawUrbanBoundary, 'urbanBoundary');
  const parcels = normalizeFeatures(raw.parcel ?? rawParcel, 'parcel');
  const parcelsB = normalizeFeatures(raw.parcelB ?? rawParcelB, 'parcelB');

  const data = {
    landuse,
    farmland,
    ecoRedline,
    urbanBoundary,
    parcel: parcels[0] ?? null,
    parcelB: parcelsB[0] ?? null,
    parcels: [parcels[0], parcelsB[0]].filter(Boolean),
  };
  data.extent = computeResourceExtent(data);
  return data;
}

/** 默认勾选全部核查图层 */
export function getDefaultCheckedKeys() {
  return CHECK_LAYERS.filter((item) => item.defaultChecked).map((item) => item.key);
}

/**
 * 汇总勾选图层的要素，作为合规预检的叠加目标层
 * 每条要素补齐 layerKey / layerName / category，
 * 下游 overlay 输出的 overlay 属性即可直接按 category 聚合。
 */
export function collectCheckFeatures(data, checkedKeys = getDefaultCheckedKeys()) {
  const checked = new Set(checkedKeys);
  const features = [];

  for (const def of CHECK_LAYERS) {
    if (!checked.has(def.key)) continue;
    for (const feature of data?.[def.key] ?? []) {
      const properties = feature.properties ?? {};
      features.push({
        id: `${def.layerId}:${feature.id}`,
        geometry: feature.geometry,
        properties: {
          layerKey: def.key,
          layerId: def.layerId,
          layerName: def.name,
          // 现状地类用具体大类（耕地/林地…），管控图层用图层名（永久基本农田…）
          category: properties.category || def.name,
          name: properties.name ?? def.name,
          code: properties.code ?? '',
        },
      });
    }
  }

  return features;
}

/**
 * 把勾选的图层键映射为 category 集合
 * 供合规规则判断“是否核查了城镇开发边界”等
 */
export function getCheckedCategories(checkedKeys = getDefaultCheckedKeys()) {
  const checked = new Set(checkedKeys);
  const categories = new Set();

  for (const def of CHECK_LAYERS) {
    if (!checked.has(def.key)) continue;
    if (def.key === 'landuse') {
      // 地类图层包含多个一级类，全部纳入已核查范围
      for (const category of Object.keys(LAND_USE_CATEGORIES)) categories.add(category);
    } else {
      categories.add(def.name);
    }
  }

  return [...categories];
}

/**
 * 图例分组：只列出实际出现在数据里的地类，避免图例与地图对不上
 * 结构兼容 Legend 组件：[{ name, entries: [{ color, label }] }]
 */
export function buildResourceLegendGroups(data) {
  const groups = [];

  const presentLandUse = new Set((data?.landuse ?? []).map((item) => item.properties?.category));
  const landUseEntries = Object.keys(LAND_USE_CATEGORIES)
    .filter((category) => presentLandUse.has(category))
    .map((category) => ({ color: LAND_USE_CATEGORIES[category].color, label: category }));
  if (landUseEntries.length) {
    groups.push({ name: '现状地类', entries: landUseEntries });
  }

  const controlEntries = Object.keys(CONTROL_LAYERS)
    .filter((name) => (data?.[CONTROL_LAYERS[name].key]?.length ?? 0) > 0)
    .map((name) => ({ color: CONTROL_LAYERS[name].color, label: name }));
  if (controlEntries.length) {
    groups.push({ name: '重点管控要素', entries: controlEntries });
  }

  if (data?.parcels?.length || data?.parcel || data?.parcelB) {
    groups.push({
      name: '预检对象',
      entries: [{ color: PARCEL_STYLE.strokeColor, label: '拟用地范围' }],
    });
  }

  return groups;
}
