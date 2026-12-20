import { describe, it, expect } from 'vitest';
import {
  ANALYSIS_COLORS,
  BUFFER_HEIGHT_MAX,
  BUFFER_HEIGHT_MIN,
  COVERAGE_COLUMN_BASE,
  COVERAGE_COLUMN_RANGE,
  buildCoverageEntries,
  buildPreflightEntries,
  buildProvinceColorMap,
  bufferHeightForDistance,
  coverageColumnHeight,
  easeOutCubic,
  preflightColorOf,
} from '../analysisSymbology.js';
import { CONTROL_LAYERS, LAND_USE_CATEGORIES } from '../../domain/landUse.js';

const square = (x, y, size) => ({
  type: 'Polygon',
  coordinates: [
    [
      [x, y],
      [x + size, y],
      [x + size, y + size],
      [x, y + size],
      [x, y],
    ],
  ],
});

describe('分析组：分析结果 3D 符号化', () => {
  it('分析1 省份颜色映射稳定且同名同色，颜色均来自暖色板', () => {
    const map = buildProvinceColorMap(['湖北', '河南', '湖北', '']);
    expect(map.size).toBe(2);
    expect(map.get('湖北')).toBe(map.get('湖北'));
    expect(map.get('湖北')).not.toBe(map.get('河南'));
    expect(ANALYSIS_COLORS).toContain(map.get('湖北'));
    expect(ANALYSIS_COLORS).toContain(map.get('河南'));
  });

  it('分析2 覆盖碎片按面积计算占比、颜色、柱高与顶部标签', () => {
    const features = [
      { id: 'big', geometry: square(110, 30, 2), properties: { subject: { name: '大省' } } },
      { id: 'small', geometry: square(116, 30, 1), properties: { subject: { name: '小省' } } },
    ];
    const { entries, totalArea, topIds } = buildCoverageEntries(features, { labelLimit: 1 });

    expect(entries).toHaveLength(2);
    expect(totalArea).toBeGreaterThan(0);
    expect(entries[0].area).toBeGreaterThan(entries[1].area);
    expect(entries[0].height).toBeGreaterThan(entries[1].height);
    expect(entries[0].percent).toBeGreaterThan(entries[1].percent);
    expect(entries[0].label).toContain('大省');
    expect(entries[0].label).toContain('%');
    expect(entries[0].label).toContain(entries[0].areaText);
    expect(ANALYSIS_COLORS).toContain(entries[0].color);
    // 仅面积最大的碎片进入顶部标签
    expect(topIds.has('big')).toBe(true);
    expect(topIds.has('small')).toBe(false);
  });

  it('分析3 柱高与缓冲体高度受上下限约束', () => {
    expect(coverageColumnHeight(0, 100)).toBe(0);
    expect(coverageColumnHeight(100, 100)).toBe(COVERAGE_COLUMN_BASE + COVERAGE_COLUMN_RANGE);
    expect(coverageColumnHeight(25, 100)).toBe(COVERAGE_COLUMN_BASE + COVERAGE_COLUMN_RANGE / 2);

    expect(bufferHeightForDistance(0)).toBe(BUFFER_HEIGHT_MIN);
    expect(bufferHeightForDistance(100000)).toBe(60000);
    expect(bufferHeightForDistance(1000000)).toBe(BUFFER_HEIGHT_MAX);
  });

  it('分析4 生长动画缓动输出在 0~1 之间', () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(0.5)).toBeCloseTo(0.875, 6);
    expect(easeOutCubic(-1)).toBe(0);
    expect(easeOutCubic(2)).toBe(1);
  });

  it('分析5 预检占压类型配色与业务字典一致，未知类型回退暖色板', () => {
    expect(preflightColorOf('耕地')).toBe(LAND_USE_CATEGORIES.耕地.color);
    expect(preflightColorOf('永久基本农田')).toBe(CONTROL_LAYERS.永久基本农田.color);
    expect(preflightColorOf('未知类型')).toBe(ANALYSIS_COLORS[0]);
  });

  it('分析6 预检占压图斑按类型着色、按面积计算柱高、占比与顶部标签', () => {
    const features = [
      {
        id: 'lu-frag',
        geometry: square(115, 36, 1),
        properties: { overlay: { category: '耕地', layerName: '现状地类' } },
      },
      {
        id: 'fm-frag',
        geometry: square(115, 36, 0.5),
        properties: { overlay: { category: '永久基本农田', layerName: '永久基本农田' } },
      },
    ];
    const { entries, totalArea, topIds } = buildPreflightEntries(features, { labelLimit: 1 });

    expect(entries).toHaveLength(2);
    expect(totalArea).toBeGreaterThan(0);
    const farmland = entries.find((entry) => entry.category === '耕地');
    const basic = entries.find((entry) => entry.category === '永久基本农田');
    expect(farmland.color).toBe(LAND_USE_CATEGORIES.耕地.color);
    expect(basic.color).toBe(CONTROL_LAYERS.永久基本农田.color);
    expect(farmland.area).toBeGreaterThan(basic.area);
    expect(farmland.height).toBeGreaterThan(basic.height);
    expect(farmland.label).toContain('耕地');
    expect(farmland.label).toContain('公顷');
    expect(farmland.percent + basic.percent).toBeCloseTo(100, 1);
    // 仅面积最大的图斑带顶部标签
    expect(topIds.has('lu-frag')).toBe(true);
    expect(topIds.has('fm-frag')).toBe(false);
  });
});
