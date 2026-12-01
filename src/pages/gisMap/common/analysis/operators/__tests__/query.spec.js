import { describe, it, expect } from 'vitest';
import { queryOperator } from '../query.js';
import { createDataset } from '../dataset.js';
import { rectangle } from './fixtures.js';
import { buildDistricts } from './fixtures.js';

describe('N 组：空间查询算子', () => {
  const dataset = createDataset(buildDistricts());

  it('N1 数据集会建立索引并记录无效要素', () => {
    expect(dataset.size).toBe(6);
    expect(dataset.indexKind).toBe('rtree');
    expect(dataset.invalid).toEqual([]);
  });

  it('N2 查询单个行政区内部的矩形，命中 1 个', () => {
    const result = queryOperator(dataset, { geometry: rectangle(100.2, 25.2, 100.8, 25.8) });
    expect(result.count).toBe(1);
    expect(result.features[0].id).toBe('D11');
  });

  it('N3 跨越多个行政区的查询，命中 2 个', () => {
    const result = queryOperator(dataset, { geometry: rectangle(100.2, 25.2, 101.8, 25.8) });
    expect(result.count).toBe(2);
    expect(result.features.map((f) => f.id).sort()).toEqual(['D11', 'D21']);
  });

  it('N4 within 谓词：完全落在查询范围内的要素', () => {
    const result = queryOperator(dataset, {
      geometry: rectangle(99, 24, 103, 28),
      predicate: 'within',
    });
    expect(result.count).toBe(6);
  });

  it('N5 contains 谓词：包含查询框的要素仅 1 个', () => {
    const result = queryOperator(dataset, {
      geometry: rectangle(100.2, 25.2, 100.8, 25.8),
      predicate: 'contains',
    });
    expect(result.count).toBe(1);
    expect(result.features[0].id).toBe('D11');
  });

  it('N6 limit 生效', () => {
    const result = queryOperator(dataset, {
      geometry: rectangle(99, 24, 103, 28),
      predicate: 'within',
      limit: 2,
    });
    expect(result.count).toBe(2);
  });

  it('N7 不传查询几何时返回全部要素', () => {
    const result = queryOperator(dataset, {});
    expect(result.count).toBe(6);
  });

  it('N8 查询结果带有正确的包围盒', () => {
    const result = queryOperator(dataset, { geometry: rectangle(100.2, 25.2, 100.8, 25.8) });
    expect(result.bbox).toEqual([100, 25, 101, 26]);
  });

  it('N9 无效要素会被记录而不是静默丢弃', () => {
    const broken = createDataset([
      ...buildDistricts(),
      { id: 'bad', geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [2, 0], [0, 0]]] } },
    ]);
    expect(broken.size).toBe(6);
    expect(broken.invalid.length).toBe(1);
    expect(broken.invalid[0].id).toBe('bad');
  });
});
