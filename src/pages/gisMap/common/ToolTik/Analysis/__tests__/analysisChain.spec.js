import { describe, it, expect } from 'vitest';
import { runPipeline } from '../../../analysis/operators/pipeline.js';
import { evaluateCompliance } from '../../../domain/compliance.js';
import { geodesicArea } from '../../../analysis/geo/geodesic.js';
import {
  DEFAULT_GROUP_BY,
  DEFAULT_SAFETY_DISTANCE,
  SAFETY_DISTANCE_PRESETS,
  createAggregateSteps,
  createBufferSteps,
  createDifferenceSteps,
  createOverlaySteps,
  formatAreaKm2,
  formatDuration,
  summarizePreflightRows,
  toFeaturePayload,
  toPlainGeometry,
} from '../analysisChain.js';

/** 逆时针正方形（度），便于与 geo 层布尔运算对齐 */
function square(x, y, size = 1) {
  return {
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
  };
}

const PARCEL = {
  id: 'parcel-1',
  geometry: square(100, 25, 0.5),
  properties: { name: '拟用地范围' },
};

/** 核查图层汇总要素：耕地覆盖整个地块，永久基本农田占地块一半 */
const TARGETS = [
  {
    id: 'landuse:lu-1',
    geometry: square(100, 25, 0.5),
    properties: {
      layerKey: 'landuse',
      layerId: 'resource:landuse',
      layerName: '现状地类',
      category: '耕地',
      name: '耕地示意区',
    },
  },
  {
    id: 'farmland:fm-1',
    geometry: square(100, 25, 0.25),
    properties: {
      layerKey: 'farmland',
      layerId: 'resource:farmland',
      layerName: '永久基本农田',
      category: '永久基本农田',
      name: '永久基本农田示意区',
    },
  },
];

describe('X 组：合规预检链路编排', () => {
  it('X1 默认链路跳过外扩，未勾选图层时不产生叠加步骤，聚合按占压类别', () => {
    expect(createBufferSteps()).toEqual([]);
    expect(createBufferSteps({ enabled: false, distance: 50000 })).toEqual([]);
    expect(createBufferSteps({ enabled: true, distance: 0 })).toEqual([]);

    expect(createOverlaySteps()).toEqual([]);
    expect(createOverlaySteps({ targetFeatures: [] })).toEqual([]);

    const steps = createAggregateSteps();
    expect(steps).toHaveLength(1);
    expect(steps[0].params).toEqual({ groupBy: DEFAULT_GROUP_BY, metrics: ['count', 'area'] });
    expect(DEFAULT_GROUP_BY).toBe('overlay.category');
  });

  it('X2 开启安全距离时生成外扩步骤并透传距离', () => {
    expect(SAFETY_DISTANCE_PRESETS).toContain(50000);
    expect(createBufferSteps({ enabled: true })).toEqual([
      { op: 'buffer', params: { distance: DEFAULT_SAFETY_DISTANCE } },
    ]);
    expect(createBufferSteps({ enabled: true, distance: 200000 })[0].params.distance).toBe(200000);
  });

  it('X3 叠加步骤以勾选图层为目标层，入参为可结构化克隆的副本', () => {
    const steps = createOverlaySteps({ targetFeatures: TARGETS });
    expect(steps).toHaveLength(1);
    expect(steps[0].op).toBe('overlay');
    expect(steps[0].params.operation).toBe('intersect');
    expect(steps[0].params.layer.count).toBe(2);
    expect(steps[0].params.layer.features).toHaveLength(2);
    expect(steps[0].params.layer.features[0].properties.category).toBe('耕地');
    // 必须是副本：Proxy 与带额外字段的对象都无法结构化克隆
    expect(steps[0].params.layer.features[0].geometry).not.toBe(TARGETS[0].geometry);
    expect(() => structuredClone(steps)).not.toThrow();
  });

  it('X4 聚合步骤支持自定义分组字段与度量', () => {
    expect(createAggregateSteps({ groupBy: 'overlay.layerName', metrics: ['area'] })[0].params).toEqual(
      { groupBy: 'overlay.layerName', metrics: ['area'] }
    );
  });

  it('X5 真实算子串起整条链路：叠加 → 按类别聚合 → 合规结论', async () => {
    const overlayLayer = await runPipeline({
      source: toFeaturePayload([PARCEL]),
      steps: createOverlaySteps({ targetFeatures: TARGETS }),
    });
    // 一个地块同时命中耕地与永久基本农田，产生 2 个占压图斑
    expect(overlayLayer.count).toBe(2);

    const table = await runPipeline({
      source: toFeaturePayload(overlayLayer.features),
      steps: createAggregateSteps(),
    });
    const keys = table.rows.map((row) => row.key).sort();
    expect(keys).toEqual(['耕地', '永久基本农田'].sort());

    const parcelArea = geodesicArea(PARCEL.geometry);
    const rows = summarizePreflightRows(table.rows, parcelArea);
    expect(rows).toHaveLength(2);
    // 永久基本农田是地块的一半，面积应小于拟用地总面积
    const farmland = rows.find((row) => row.key === '永久基本农田');
    expect(farmland.area).toBeGreaterThan(0);
    expect(farmland.area).toBeLessThan(parcelArea);
    expect(farmland.areaText).toMatch(/公顷$/);

    const conclusion = evaluateCompliance(table.rows, {
      parcelArea,
      checked: ['耕地', '永久基本农田'],
    });
    expect(conclusion.level).toBe('prohibited');
    expect(conclusion.items[0].key).toBe('永久基本农田');
    expect(conclusion.items.some((item) => item.key === '耕地')).toBe(true);
    expect(conclusion.summary).toContain('建议调整选址方案');
  });

  it('X6 外扩安全距离可直接作为叠加链路的起点', async () => {
    const bufferLayer = await runPipeline({
      source: toFeaturePayload([PARCEL]),
      steps: createBufferSteps({ enabled: true, distance: 20000 }),
    });
    expect(bufferLayer.count).toBe(1);
    expect(bufferLayer.features[0].properties.bufferDistance).toBe(20000);
    // 外扩后的范围比原地块更大，可继续作为叠加段的 source
    expect(geodesicArea(bufferLayer.features[0].geometry)).toBeGreaterThan(
      geodesicArea(PARCEL.geometry)
    );
  });

  it('X6b 智能避让：difference 从拟用地中裁掉需避让图层', async () => {
    expect(createDifferenceSteps()).toEqual([]);
    const steps = createDifferenceSteps({ targetFeatures: [TARGETS[1]] });
    expect(steps).toHaveLength(1);
    expect(steps[0].op).toBe('overlay');
    expect(steps[0].params.operation).toBe('difference');

    const remaining = await runPipeline({
      source: toFeaturePayload([PARCEL]),
      steps,
    });
    expect(remaining.count).toBe(1);
    const remainingArea = geodesicArea(remaining.features[0].geometry);
    const parcelArea = geodesicArea(PARCEL.geometry);
    expect(remainingArea).toBeGreaterThan(0);
    expect(remainingArea).toBeLessThan(parcelArea);
  });

  it('X7 预检统计行换算公顷、占比，过滤空面积碎片并支持截断', () => {
    const rows = summarizePreflightRows(
      [
        { key: '耕地', count: 2, area: 3e6 },
        { key: '永久基本农田', count: 1, area: 1.1e6 },
        { key: '', count: 1, area: 9e6 },
        { key: '林地', count: 1, area: 0 },
      ],
      12.6e6
    );

    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      key: '耕地',
      count: 2,
      areaText: '300 公顷',
      ratioText: '23.8%',
    });
    expect(rows[1].ratioText).toBe('8.7%');
    expect(summarizePreflightRows([{ key: '耕地', area: 3e6 }], 12.6e6, 1)).toHaveLength(1);
    expect(summarizePreflightRows([{ key: '耕地', area: 3e6 }], 0)[0].ratioText).toBe('0.0%');
  });

  it('X8 面积与耗时格式化', () => {
    expect(formatAreaKm2(undefined)).toBe('—');
    expect(formatAreaKm2(5e8)).toBe('500 km²');
    expect(formatAreaKm2(2.5e9)).toBe('2,500 km²');
    expect(formatDuration(320)).toBe('320 ms');
    expect(formatDuration(2480)).toBe('2.48 s');
    expect(formatDuration(-1)).toBe('—');
  });

  it('X9 跨线程入参只保留 type 与 coordinates，Proxy 也能安全克隆', () => {
    const proxied = new Proxy(
      { type: 'Polygon', coordinates: square(100, 25).coordinates, extra: '任意附加字段' },
      {}
    );
    const plain = toPlainGeometry(proxied);

    expect(plain).toEqual({ type: 'Polygon', coordinates: square(100, 25).coordinates });
    expect(plain).not.toBe(proxied);
    expect(() => structuredClone(plain)).not.toThrow();

    const payload = toFeaturePayload([{ id: 'a', geometry: proxied, properties: { name: 'A省' } }]);
    expect(payload[0].id).toBe('a');
    expect(payload[0].properties).toEqual({ name: 'A省' });
    expect(() => structuredClone(payload)).not.toThrow();
  });
});
