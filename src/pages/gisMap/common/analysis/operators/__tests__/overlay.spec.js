import { describe, it, expect } from 'vitest';
import { overlayOperator } from '../overlay.js';
import { createLayer } from '../layer.js';
import { geodesicArea } from '../../geo/geodesic.js';
import { cityLayer, districtLayer, rectangle } from './fixtures.js';

describe('O 组：叠加算子', () => {
  it('O1 求交：6 个行政区与 2 个城市相交产生 6 个碎片', () => {
    const result = overlayOperator(districtLayer(), {
      layer: cityLayer(),
      operation: 'intersect',
    });
    expect(result.count).toBe(6);
  });

  it('O2 碎片同时保留主体与目标的属性', () => {
    const result = overlayOperator(districtLayer(), {
      layer: cityLayer(),
      operation: 'intersect',
    });
    const piece = result.features[0];
    expect(piece.properties.subjectId).toBeDefined();
    expect(piece.properties.overlayId).toBeDefined();
    expect(piece.properties.subject.region).toBeDefined();
    expect(['南区', '北区']).toContain(piece.properties.overlay.name);
    // 碎片 id 由两侧 id 组合，便于追溯
    expect(piece.id).toContain('::');
  });

  it('O3 求交结果的几何落在目标范围内', () => {
    const result = overlayOperator(districtLayer(), {
      layer: cityLayer(),
      operation: 'intersect',
    });
    const single = geodesicArea({
      type: 'Polygon',
      coordinates: [[[100, 25], [101, 25], [101, 26], [100, 26], [100, 25]]],
    });
    for (const piece of result.features) {
      // 每个碎片面积不应超过单个行政区
      expect(geodesicArea(piece.geometry)).toBeLessThan(single * 1.01);
    }
  });

  it('O4 求差：被小方块切掉一块后面积减少', () => {
    const layer = districtLayer();
    const cutter = createLayer([
      { id: 'cut', geometry: rectangle(100.4, 25.4, 100.6, 25.6), properties: {} },
    ]);
    const result = overlayOperator(layer, { layer: cutter, operation: 'difference' });

    // 只有被切到的行政区面积变化，其余保持原样
    expect(result.count).toBe(6);
    const cut = result.features.find((f) => f.id === 'D11');
    const original = layer.features.find((f) => f.id === 'D11');
    expect(geodesicArea(cut.geometry)).toBeLessThan(geodesicArea(original.geometry));

    const untouched = result.features.find((f) => f.id === 'D12');
    const untouchedOriginal = layer.features.find((f) => f.id === 'D12');
    expect(geodesicArea(untouched.geometry) / geodesicArea(untouchedOriginal.geometry)).toBeCloseTo(1, 6);
  });

  it('O5 求并：相邻两个行政区合并后面积约为两倍', () => {
    const left = createLayer([
      { id: 'D11', geometry: rectangle(100, 25, 101, 26), properties: {} },
    ]);
    const right = createLayer([
      { id: 'D21', geometry: rectangle(101, 25, 102, 26), properties: {} },
    ]);
    const merged = overlayOperator(left, { layer: right, operation: 'union' });

    expect(merged.count).toBe(1);
    expect(geodesicArea(merged.features[0].geometry)).toBeCloseTo(
      geodesicArea(left.features[0].geometry) + geodesicArea(right.features[0].geometry),
      -6
    );
  });

  it('O6 求交无候选时不产生要素', () => {
    const far = createLayer([
      { id: 'far', geometry: rectangle(110, 40, 111, 41), properties: {} },
    ]);
    expect(overlayOperator(districtLayer(), { layer: far, operation: 'intersect' }).count).toBe(0);
  });

  it('O7 未知叠加方式抛出明确错误', () => {
    expect(() => overlayOperator(districtLayer(), { layer: cityLayer(), operation: 'clip' })).toThrow(
      /未知的叠加方式/
    );
  });
});
