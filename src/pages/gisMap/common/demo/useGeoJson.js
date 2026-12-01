/**
 * 演示页数据装配
 * 面积在这里用 geo 层算好，作为分级设色的数据字段
 */
import rawData from '../data/china-provinces.json';
import { normalize, bboxOf } from '../analysis/geo/normalize.js';
import { geodesicArea } from '../analysis/geo/geodesic.js';

/**
 * 读取并归一化省级边界
 * 输出结构正好是内核 LayerSpec.features 的形态：{ id, properties, geometry }
 */
export function loadProvinceFeatures(raw = rawData) {
  const list = raw?.features ?? [];
  const result = [];

  list.forEach((feature, index) => {
    const geometry = normalize(feature.geometry);
    if (!geometry) return;

    result.push({
      id: feature.properties?.gb ?? index,
      properties: {
        name: feature.properties?.name ?? `区域${index + 1}`,
        gb: feature.properties?.gb ?? '',
        // 测地面积（平方米），由 geo 层计算，不依赖地图引擎
        area: geodesicArea(geometry),
      },
      geometry,
    });
  });

  return result;
}

/** 合并所有要素的经纬度包围盒 */
export function computeExtent(features) {
  if (!features?.length) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const feature of features) {
    const box = bboxOf(feature.geometry);
    if (box[0] < minX) minX = box[0];
    if (box[1] < minY) minY = box[1];
    if (box[2] > maxX) maxX = box[2];
    if (box[3] > maxY) maxY = box[3];
  }
  return [minX, minY, maxX, maxY];
}
