import { describe, it, expect } from 'vitest';
import { aggregateOperator } from '../aggregate.js';
import { overlayOperator } from '../overlay.js';
import { createLayer } from '../layer.js';
import { geodesicArea } from '../../geo/geodesic.js';
import { cityLayer, districtLayer, rectangle } from './fixtures.js';

describe('P 组：聚合算子', () => {
  it('P1 按属性分组产生两行', () => {
    const result = aggregateOperator(districtLayer(), { groupBy: 'properties.region' });
    expect(result.rows.length).toBe(2);
    expect(result.rows.map((r) => r.key).sort()).toEqual(['north', 'south']);
    expect(result.rows.every((r) => r.count === 3)).toBe(true);
  });

  it('P2 省略 properties. 前缀也能取到属性', () => {
    const result = aggregateOperator(districtLayer(), { groupBy: 'region' });
    expect(result.rows.map((r) => r.key).sort()).toEqual(['north', 'south']);
  });

  it('P3 可按叠加结果的嵌套属性分组', () => {
    const pieces = overlayOperator(districtLayer(), {
      layer: cityLayer(),
      operation: 'intersect',
    });
    const result = aggregateOperator(pieces, { groupBy: 'overlay.name', metrics: ['count', 'area'] });
    expect(result.rows.length).toBe(2);
    expect(result.rows.map((r) => r.key).sort()).toEqual(['北区', '南区']);
    expect(result.totals.count).toBe(6);
  });

  it('P4 只统计 count 时不计算面积', () => {
    const result = aggregateOperator(districtLayer(), { groupBy: 'region', metrics: ['count'] });
    expect(result.rows[0].area).toBeUndefined();
    expect(result.totals.count).toBe(6);
    expect(result.totals.area).toBeUndefined();
  });

  it('P5 分组面积之和等于逐要素面积之和', () => {
    const layer = districtLayer();
    const result = aggregateOperator(layer, { groupBy: 'region', metrics: ['count', 'area'] });
    const expected = layer.features.reduce((sum, f) => sum + geodesicArea(f.geometry), 0);
    expect(Math.abs(result.totals.area - expected) / expected).toBeLessThan(1e-9);
  });

  it('P6 不传 groupBy 时汇总为一行', () => {
    const result = aggregateOperator(districtLayer(), {});
    expect(result.rows.length).toBe(1);
    expect(result.rows[0].key).toBe('total');
    expect(result.rows[0].count).toBe(6);
  });

  it('P7 groupBy 支持函数', () => {
    const result = aggregateOperator(districtLayer(), {
      groupBy: (feature) => (feature.properties.name.startsWith('区1') ? '第一列' : '其他'),
    });
    expect(result.rows.length).toBe(2);
    expect(result.rows.find((r) => r.key === '第一列').count).toBe(2);
  });

  it('P8 平面口径与测地口径产生差异', () => {
    const spans = createLayer([
      { id: 'tall', geometry: rectangle(100, 25, 101, 40), properties: {} },
    ]);
    const geodesic = aggregateOperator(spans, { metrics: ['area'], measure: 'geodesic' });
    const planar = aggregateOperator(spans, { metrics: ['area'], measure: 'planar' });
    // 跨纬度较大时，两种口径不应相同
    expect(Math.abs(geodesic.totals.area - planar.totals.area) / geodesic.totals.area).toBeGreaterThan(0.01);
  });

  it('P9 行按面积降序排列', () => {
    const result = aggregateOperator(districtLayer(), { groupBy: 'region', metrics: ['count', 'area'] });
    expect(result.rows[0].area).toBeGreaterThanOrEqual(result.rows[1].area);
  });

  it('P10 空 Layer 返回空统计', () => {
    const result = aggregateOperator(createLayer([]), { groupBy: 'region' });
    expect(result.rows).toEqual([]);
    expect(result.totals.count).toBe(0);
  });
});
