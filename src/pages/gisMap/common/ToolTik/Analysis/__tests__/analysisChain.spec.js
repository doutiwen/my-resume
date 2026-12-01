import { describe, it, expect } from 'vitest';
import { runPipeline } from '../../../analysis/operators/pipeline.js';
import {
  BUFFER_PRESETS,
  DEFAULT_BUFFER_DISTANCE,
  createAggregateSteps,
  createBufferSteps,
  createOverlaySteps,
  formatAreaKm2,
  formatDuration,
  summarizeRows,
  toFeaturePayload,
  toPlainGeometry,
} from '../analysisChain.js';

/** 相邻的两个 1°×1° 省 */
function square(x, y) {
  return {
    type: 'Polygon',
    coordinates: [
      [
        [x, y],
        [x + 1, y],
        [x + 1, y + 1],
        [x, y + 1],
        [x, y],
      ],
    ],
  };
}

const PROVINCES = [
  { id: 'a', geometry: square(100, 25), properties: { name: 'A省' } },
  { id: 'b', geometry: square(101, 25), properties: { name: 'B省' } },
];

describe('X 组：分析链编排', () => {
  it('X1 未选中要素时三段都不产生步骤', () => {
    expect(createBufferSteps({ selected: null })).toEqual([]);
    expect(createOverlaySteps({ bufferLayer: null })).toEqual([]);
    // 聚合段不依赖数据，始终返回一条步骤
    expect(createAggregateSteps()).toHaveLength(1);
  });

  it('X2 第一段为查询 + 缓冲，谓词用 contains 只命中选中省', () => {
    const steps = createBufferSteps({ selected: PROVINCES[0] });
    expect(steps.map((step) => step.op)).toEqual(['query', 'buffer']);
    expect(steps[0].params.predicate).toBe('contains');
    expect(steps[0].params.geometry).toEqual(PROVINCES[0].geometry);
    // 必须是副本：Proxy 与带额外字段的对象都无法结构化克隆
    expect(steps[0].params.geometry).not.toBe(PROVINCES[0].geometry);
  });

  it('X3 缓冲距离透传给算子', () => {
    const steps = createBufferSteps({ selected: PROVINCES[0], distance: 150000 });
    expect(steps[1].params.distance).toBe(150000);
    expect(BUFFER_PRESETS).toContain(150000);
    expect(createBufferSteps({ selected: PROVINCES[0] })[1].params.distance).toBe(
      DEFAULT_BUFFER_DISTANCE
    );
  });

  it('X4 第二段把缓冲面作为叠加目标，操作为相交', () => {
    const bufferLayer = { features: [{ id: 'a', geometry: square(100, 25), properties: { name: 'A省' } }] };
    const steps = createOverlaySteps({ bufferLayer });
    expect(steps).toHaveLength(1);
    expect(steps[0].op).toBe('overlay');
    expect(steps[0].params.operation).toBe('intersect');
    expect(steps[0].params.layer.features).toHaveLength(1);
    expect(steps[0].params.layer.count).toBe(1);
  });

  it('X5 缓冲面为空时不产生叠加步骤', () => {
    expect(createOverlaySteps({ bufferLayer: { features: [] } })).toEqual([]);
  });

  it('X6 第三段按被覆盖省分组统计', () => {
    expect(createAggregateSteps()[0].params).toEqual({
      groupBy: 'subject.name',
      metrics: ['count', 'area'],
    });
  });

  it('X7 三段在本机串起来跑通，且只缓冲选中的省', async () => {
    const source = { features: PROVINCES, count: PROVINCES.length };

    const bufferLayer = await runPipeline({
      source,
      steps: createBufferSteps({ selected: PROVINCES[0], distance: 30000 }),
    });
    // 只缓冲 A 省：用 intersects 会把相邻的 B 省一起命中
    expect(bufferLayer.count).toBe(1);

    const overlayLayer = await runPipeline({
      source: toFeaturePayload(PROVINCES),
      steps: createOverlaySteps({ bufferLayer }),
    });
    expect(overlayLayer.count).toBeGreaterThanOrEqual(2);

    const table = await runPipeline({
      source: toFeaturePayload(overlayLayer.features),
      steps: createAggregateSteps(),
    });
    const keys = table.rows.map((row) => row.key);
    expect(keys).toContain('A省');
    expect(keys).toContain('B省');
    // 聚合结果按面积降序，A 省被覆盖得更多
    expect(keys[0]).toBe('A省');
    expect(table.totals.area).toBeGreaterThan(0);
  });

  it('X8 统计行按面积换算并给出占比', () => {
    const rows = summarizeRows(
      [
        { key: 'A省', count: 2, area: 3e10 },
        { key: 'B省', count: 1, area: 1e10 },
      ],
      { area: 4e10 }
    );

    expect(rows).toHaveLength(2);
    expect(rows[0].areaText).toBe('30,000 km²');
    expect(rows[0].percent).toBe(75);
    expect(rows[1].percent).toBe(25);
  });

  it('X9 统计行按 limit 截断，缺失面积按 0 处理', () => {
    const rows = summarizeRows(
      [
        { key: 'A', count: 1, area: 1e10 },
        { key: 'B', count: 1, area: 1e10 },
        { key: 'C', count: 1 },
      ],
      {},
      2
    );
    expect(rows).toHaveLength(2);
    expect(summarizeRows([{ key: 'C', count: 1 }], {}, 5)[0]).toMatchObject({
      area: 0,
      percent: 0,
      areaText: '0.00 km²',
    });
  });

  it('X10 面积与耗时格式化', () => {
    expect(formatAreaKm2(undefined)).toBe('—');
    expect(formatAreaKm2(5e8)).toBe('500 km²');
    expect(formatAreaKm2(2.5e9)).toBe('2,500 km²');
    expect(formatDuration(320)).toBe('320 ms');
    expect(formatDuration(2480)).toBe('2.48 s');
    expect(formatDuration(-1)).toBe('—');
  });

  it('X11 跨线程入参只保留 type 与 coordinates，Proxy 也能安全克隆', () => {
    // 用 Proxy 模拟响应式对象：结构化克隆会拒绝这类对象
    const proxied = new Proxy(
      { type: 'Polygon', coordinates: square(100, 25).coordinates, extra: '任意附加字段' },
      {}
    );
    const plain = toPlainGeometry(proxied);

    expect(plain).toEqual({ type: 'Polygon', coordinates: square(100, 25).coordinates });
    expect(plain).not.toBe(proxied);
    // 真正过一遍结构化克隆，确保 Worker 侧收得到
    expect(() => structuredClone(plain)).not.toThrow();

    const payload = toFeaturePayload([{ id: 'a', geometry: proxied, properties: { name: 'A省' } }]);
    expect(payload[0].id).toBe('a');
    expect(payload[0].properties).toEqual({ name: 'A省' });
    expect(() => structuredClone(payload)).not.toThrow();
  });
});
