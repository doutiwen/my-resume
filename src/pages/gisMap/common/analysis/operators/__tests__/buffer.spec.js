import { describe, it, expect } from 'vitest';
import { bufferOperator } from '../buffer.js';
import { createLayer } from '../layer.js';
import { AnalysisAbortError } from '../abort.js';
import { geodesicArea } from '../../geo/geodesic.js';
import { districtLayer, rectangle } from './fixtures.js';

describe('M 组：缓冲算子', () => {
  it('M1 面要素缓冲后面积增大', () => {
    const layer = createLayer([
      { id: 'a', geometry: rectangle(100, 25, 101, 26), properties: {} },
    ]);
    const buffered = bufferOperator(layer, { distance: 500 });
    expect(buffered.count).toBe(1);
    expect(geodesicArea(buffered.features[0].geometry)).toBeGreaterThan(
      geodesicArea(layer.features[0].geometry)
    );
  });

  it('M2 距离为 0 时几何不变', () => {
    const layer = districtLayer();
    const buffered = bufferOperator(layer, { distance: 0 });
    expect(buffered.count).toBe(layer.count);
    const before = geodesicArea(layer.features[0].geometry);
    const after = geodesicArea(buffered.features[0].geometry);
    expect(Math.abs(after - before) / before).toBeLessThan(1e-9);
  });

  it('M3 保留原始属性并记录缓冲距离', () => {
    const buffered = bufferOperator(districtLayer(), { distance: 300 });
    const feature = buffered.features[0];
    expect(feature.properties.name).toBe('区1-1');
    expect(feature.properties.region).toBe('south');
    expect(feature.properties.bufferDistance).toBe(300);
  });

  it('M4 要素 id 与数量保持不变', () => {
    const layer = districtLayer();
    const buffered = bufferOperator(layer, { distance: 200 });
    expect(buffered.count).toBe(6);
    expect(buffered.features.map((f) => f.id)).toEqual(layer.features.map((f) => f.id));
  });

  it('M5 无效几何被跳过而不报错', () => {
    const layer = createLayer([
      { id: 'ok', geometry: rectangle(100, 25, 101, 26), properties: {} },
      { id: 'bad', geometry: null, properties: {} },
    ]);
    const buffered = bufferOperator(layer, { distance: 100 });
    expect(buffered.count).toBe(1);
    expect(buffered.features[0].id).toBe('ok');
  });

  it('M6 取消信号会在处理中途抛出', () => {
    const controller = new AbortController();
    controller.abort();
    expect(() => bufferOperator(districtLayer(), { distance: 100 }, { signal: controller.signal })).toThrow(
      AnalysisAbortError
    );
  });
});
