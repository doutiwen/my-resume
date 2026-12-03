// 渲染性能统计回归：批次计数、耗时与清零
import { describe, expect, it } from 'vitest';
import { perf, recordBatch, recordNodeRender, resetPerf } from '../perf';

describe('perf 统计', () => {
  it('记录变更批次与渲染次数', () => {
    resetPerf();
    recordBatch(['a', 'b']);
    expect(perf.lastBatchCount).toBe(2);
    expect(perf.lastBatchIds).toEqual(['a', 'b']);

    recordNodeRender('a');
    recordNodeRender('a');
    recordNodeRender('b');
    expect(perf.totalRenders).toBe(3);
    expect(perf.renderCounts.a).toBe(2);
    expect(perf.renderCounts.b).toBe(1);
  });

  it('批次内渲染会记录耗时', () => {
    resetPerf();
    recordBatch(['a']);
    recordNodeRender('a');
    expect(perf.lastBatchMs).toBeGreaterThanOrEqual(0);
  });

  it('重置后统计归零', () => {
    recordBatch(['a']);
    recordNodeRender('a');
    resetPerf();
    expect(perf.totalRenders).toBe(0);
    expect(perf.lastBatchCount).toBe(0);
    expect(perf.lastBatchMs).toBe(0);
    expect(perf.renderCounts).toEqual({});
  });
});
