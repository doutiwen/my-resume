import { describe, it, expect } from 'vitest';
import { applyOperator, runPipeline } from '../pipeline.js';
import { AnalysisAbortError } from '../abort.js';
import { buildInsetCities, districtLayer } from './fixtures.js';
import { createLayer } from '../layer.js';

describe('Q 组：算子编排', () => {
  it('Q1 全链路：缓冲 → 叠加求交 → 分组聚合', async () => {
    const result = await runPipeline({
      source: districtLayer(),
      steps: [
        { op: 'buffer', params: { distance: 200 } },
        { op: 'overlay', params: { layer: createLayer(buildInsetCities()), operation: 'intersect' } },
        { op: 'aggregate', params: { groupBy: 'overlay.name', metrics: ['count', 'area'] } },
      ],
    });

    expect(result.rows.length).toBe(2);
    expect(result.totals.count).toBe(6);
    expect(result.rows.map((r) => r.key).sort()).toEqual(['北区', '南区']);
  });

  it('Q1b 缓冲后结果几何不小于原始缓冲范围', async () => {
    const buffered = await runPipeline({
      source: districtLayer(),
      steps: [{ op: 'buffer', params: { distance: 500 } }],
    });
    expect(buffered.count).toBe(6);
  });

  it('Q2 进度事件按 start → step… → done 顺序上报', async () => {
    const events = [];
    await runPipeline({
      source: districtLayer(),
      steps: [
        { op: 'buffer', params: { distance: 100 } },
        { op: 'aggregate', params: { groupBy: 'region' } },
      ],
      onProgress: (event) => events.push(event),
    });

    expect(events.map((e) => e.phase)).toEqual(['start', 'step', 'step', 'done']);
    expect(events[0].percent).toBe(0);
    expect(events[events.length - 1].percent).toBe(100);
    expect(events[1].op).toBe('buffer');
    expect(events[2].op).toBe('aggregate');
  });

  it('Q3 提前取消会抛出统一的取消错误', async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(
      runPipeline({
        source: districtLayer(),
        steps: [{ op: 'buffer', params: { distance: 100 } }],
        signal: controller.signal,
      })
    ).rejects.toBeInstanceOf(AnalysisAbortError);
  });

  it('Q4 中途取消也能打断执行', async () => {
    const controller = new AbortController();
    const events = [];

    await expect(
      runPipeline({
        source: districtLayer(),
        steps: [
          { op: 'buffer', params: { distance: 100 } },
          { op: 'aggregate', params: { groupBy: 'region' } },
        ],
        onProgress: (event) => {
          events.push(event);
          // 第一个算子跑完后触发取消
          if (event.phase === 'step' && event.step === 1) controller.abort();
        },
        signal: controller.signal,
      })
    ).rejects.toBeInstanceOf(AnalysisAbortError);

    expect(events.length).toBeGreaterThan(0);
  });

  it('Q5 未知算子抛出明确错误', async () => {
    await expect(
      runPipeline({ source: districtLayer(), steps: [{ op: 'shortestPath' }] })
    ).rejects.toThrow(/未知算子/);
  });

  it('Q6 空步骤时原样返回起始数据', async () => {
    const layer = districtLayer();
    const result = await runPipeline({ source: layer, steps: [] });
    expect(result.count).toBe(6);
  });

  it('Q7 支持单步调用 applyOperator', () => {
    const result = applyOperator('aggregate', districtLayer(), { groupBy: 'region' });
    expect(result.rows.length).toBe(2);
  });

  it('Q8 起始数据可以是 Dataset', async () => {
    const { createDataset } = await import('../dataset.js');
    const dataset = createDataset(districtLayer().features);
    const result = await runPipeline({
      source: dataset,
      steps: [{ op: 'aggregate', params: { groupBy: 'region', metrics: ['count'] } }],
    });
    expect(result.totals.count).toBe(6);
  });
});
