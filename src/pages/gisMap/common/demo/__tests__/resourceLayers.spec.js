import { describe, it, expect } from 'vitest';
import {
  CHECK_LAYERS,
  RESOURCE_LAYER_IDS,
  buildResourceLegendGroups,
  collectCheckFeatures,
  getCheckedCategories,
  getDefaultCheckedKeys,
  loadResourceLayers,
} from '../resourceLayers.js';
import { intersect } from '../../analysis/geo/boolean.js';

const data = loadResourceLayers();

describe('自然资源演示数据装配（全国尺度）', () => {
  it('五类演示数据全部通过归一化并可计算面积', () => {
    expect(data.landuse.length).toBeGreaterThanOrEqual(10);
    expect(data.farmland.length).toBe(5);
    expect(data.ecoRedline.length).toBe(4);
    expect(data.urbanBoundary.length).toBe(6);
    expect(data.parcel).toBeTruthy();
    expect(data.parcelB).toBeTruthy();
    expect(data.parcels).toHaveLength(2);

    const all = [
      ...data.landuse,
      ...data.farmland,
      ...data.ecoRedline,
      ...data.urbanBoundary,
      data.parcel,
      data.parcelB,
    ];
    for (const feature of all) {
      expect(feature.geometry.type).toBe('Polygon');
      expect(feature.properties.area).toBeGreaterThan(0);
      expect(typeof feature.properties.name).toBe('string');
    }
  });

  it('数据范围覆盖全国主要区域', () => {
    const [minX, minY, maxX, maxY] = data.extent;
    expect(minX).toBeLessThan(80);
    expect(maxX).toBeGreaterThan(125);
    expect(minY).toBeLessThan(30);
    expect(maxY).toBeGreaterThan(45);
  });

  it('现状地类只使用业务字典里的一级类', () => {
    const categories = new Set(data.landuse.map((item) => item.properties.category));
    expect(categories).toEqual(new Set(['耕地', '林地', '草地', '其他']));
  });

  it('示例地块命中耕地与永久基本农田，且位于城镇开发边界外', () => {
    const hits = (list) =>
      list.some((feature) => Boolean(intersect(data.parcel.geometry, feature.geometry)));

    expect(hits(data.landuse)).toBe(true);
    expect(hits(data.farmland)).toBe(true);
    expect(hits(data.urbanBoundary)).toBe(false);

    const hitLandUse = data.landuse.filter((feature) =>
      Boolean(intersect(data.parcel.geometry, feature.geometry))
    );
    expect(hitLandUse.every((item) => item.properties.category === '耕地')).toBe(true);
  });

  it('示例方案 B 位于城镇开发边界内，且不占压耕地、永久基本农田与生态保护红线', () => {
    const hits = (list) =>
      list.some((feature) => Boolean(intersect(data.parcelB.geometry, feature.geometry)));

    expect(hits(data.urbanBoundary)).toBe(true);
    expect(hits(data.landuse)).toBe(false);
    expect(hits(data.farmland)).toBe(false);
    expect(hits(data.ecoRedline)).toBe(false);
  });

  it('核查图层清单与默认勾选保持一致', () => {
    expect(CHECK_LAYERS.map((item) => item.name)).toEqual([
      '现状地类',
      '永久基本农田',
      '生态保护红线',
      '城镇开发边界',
    ]);
    expect(getDefaultCheckedKeys()).toEqual(CHECK_LAYERS.map((item) => item.key));
    expect(RESOURCE_LAYER_IDS.PARCEL).toBe('resource:parcel');
  });

  it('collectCheckFeatures 汇总勾选图层并携带业务分类', () => {
    const all = collectCheckFeatures(data);
    const total =
      data.landuse.length +
      data.farmland.length +
      data.ecoRedline.length +
      data.urbanBoundary.length;
    expect(all).toHaveLength(total);

    const landUse = all.filter((item) => item.properties.layerKey === 'landuse');
    expect(landUse).toHaveLength(data.landuse.length);
    expect(new Set(landUse.map((item) => item.properties.category))).toEqual(
      new Set(['耕地', '林地', '草地', '其他'])
    );

    const farmland = all.find((item) => item.properties.layerKey === 'farmland');
    expect(farmland.properties.category).toBe('永久基本农田');
    expect(
      all.every(
        (item) =>
          item.id.includes(':') &&
          item.properties.layerId &&
          item.properties.layerName &&
          item.properties.category
      )
    ).toBe(true);
  });

  it('只收集勾选图层，getCheckedCategories 正确映射类别', () => {
    const subset = collectCheckFeatures(data, ['farmland', 'urbanBoundary']);
    expect(subset).toHaveLength(data.farmland.length + data.urbanBoundary.length);
    expect(
      subset.every((item) => ['farmland', 'urbanBoundary'].includes(item.properties.layerKey))
    ).toBe(true);

    expect(getCheckedCategories(['farmland', 'urbanBoundary'])).toEqual([
      '永久基本农田',
      '城镇开发边界',
    ]);

    const landCategories = getCheckedCategories(['landuse']);
    expect(landCategories).toContain('耕地');
    expect(landCategories).toContain('林地');
    expect(landCategories).not.toContain('永久基本农田');
    expect(getCheckedCategories([])).toEqual([]);
  });

  it('图例只列出数据中实际出现的地类', () => {
    const groups = buildResourceLegendGroups(data);
    expect(groups.map((group) => group.name)).toEqual(['现状地类', '重点管控要素', '预检对象']);
    expect(groups[0].entries.map((entry) => entry.label)).toEqual(['耕地', '林地', '草地', '其他']);
    expect(groups[1].entries.map((entry) => entry.label)).toEqual([
      '永久基本农田',
      '生态保护红线',
      '城镇开发边界',
    ]);
    expect(groups[2].entries[0].label).toBe('拟用地范围');
  });

  it('支持注入原始数据覆盖口', () => {
    const empty = { features: [] };
    const custom = loadResourceLayers({
      landuse: empty,
      farmland: empty,
      ecoRedline: empty,
      urbanBoundary: empty,
      parcel: empty,
      parcelB: empty,
    });
    expect(custom.landuse).toEqual([]);
    expect(custom.parcel).toBeNull();
    expect(custom.parcelB).toBeNull();
    expect(custom.parcels).toEqual([]);
    expect(custom.extent).toBeNull();
    expect(buildResourceLegendGroups(custom)).toEqual([]);
  });
});
