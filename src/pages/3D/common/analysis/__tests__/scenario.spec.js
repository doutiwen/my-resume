import { describe, it, expect } from 'vitest';
import {
  createScenarioSnapshot,
  describeScenario,
  compareScenarios,
  formatScenarioValue,
  formatScenarioDelta,
} from '../scenario.js';

/** 只造对比需要的字段，不跑城市生成，保证单测快且口径稳定 */
function makeNetwork({ metrics = {}, approval = {}, options = {} } = {}) {
  return {
    metrics: {
      coverage: 1,
      avgMinutes: 2.8,
      p90Minutes: 4.2,
      conflictCount: 0,
      passedRate: 1,
      rejectedCount: 0,
      routeCount: 20,
      stationCount: 3,
      demandCount: 20,
      maxMinutes: 15,
      ...metrics,
    },
    approval: {
      status: 'approved',
      rejectedCount: 0,
      warningCount: 0,
      issues: [],
      ...approval,
    },
    options: { stationCount: 3, layerAGL: 90, demandCount: 24, ...options },
    routes: [],
    demand: [],
    stations: [],
  };
}

function rowOf(result, key) {
  return result.rows.find((row) => row.key === key);
}

describe('方案快照与对比', () => {
  it('快照固化摘要，不随后续网络变化', () => {
    const network = makeNetwork();
    const snapshot = createScenarioSnapshot(network, { label: '方案 A', seed: 20261208 });

    expect(snapshot.metrics.coverage).toBe(1);
    expect(snapshot.approval.status).toBe('approved');
    expect(snapshot.network).toBe(network);

    network.metrics.coverage = 0.5;
    network.approval.status = 'rejected';

    expect(snapshot.metrics.coverage).toBe(1);
    expect(snapshot.approval.status).toBe('approved');
  });

  it('方案槽摘要取网络实际站数与需求数', () => {
    const snapshot = createScenarioSnapshot(
      makeNetwork({
        options: { layerAGL: 60, stationCount: 2, demandCount: 16 },
        metrics: { stationCount: 2, demandCount: 16 },
      }),
      { label: 'B', seed: 1 }
    );
    expect(describeScenario(snapshot)).toBe('60m · 2 站 · 16 需求');
    expect(describeScenario(null)).toBe('');
  });

  it('高的覆盖率、低的时效分别标记到更优一侧', () => {
    const a = createScenarioSnapshot(makeNetwork({ metrics: { coverage: 0.88, avgMinutes: 3.2 } }), {
      label: 'A',
      seed: 7,
    });
    const b = createScenarioSnapshot(makeNetwork({ metrics: { coverage: 1, avgMinutes: 2.8 } }), {
      label: 'B',
      seed: 7,
    });

    const result = compareScenarios(a, b);

    expect(result.comparable).toBe(true);
    expect(result.warnings).toHaveLength(0);

    expect(rowOf(result, 'coverage').better).toBe('b');
    expect(rowOf(result, 'coverage').delta).toBeCloseTo(0.12, 5);
    expect(rowOf(result, 'avgMinutes').better).toBe('b');
    expect(rowOf(result, 'conflictCount').better).toBeNull();
    // 起降点、需求点属于口径项，不判优劣
    expect(rowOf(result, 'stationCount').better).toBeNull();
  });

  it('跨种子与不同需求数给出错误级警告，但仍返回对比行', () => {
    const a = createScenarioSnapshot(
      makeNetwork({ options: { demandCount: 16 }, metrics: { demandCount: 16 } }),
      { label: 'A', seed: 1 }
    );
    const b = createScenarioSnapshot(
      makeNetwork({ options: { demandCount: 32 }, metrics: { demandCount: 32 } }),
      { label: 'B', seed: 2 }
    );

    const result = compareScenarios(a, b);

    expect(result.comparable).toBe(false);
    expect(result.warnings.filter((item) => item.level === 'error')).toHaveLength(2);
    expect(result.rows).toHaveLength(9);
  });

  it('起降点与高度不同只提示，不算不可比', () => {
    const a = createScenarioSnapshot(
      makeNetwork({
        options: { stationCount: 2, layerAGL: 60 },
        metrics: { stationCount: 2 },
      }),
      { label: 'A', seed: 7 }
    );
    const b = createScenarioSnapshot(
      makeNetwork({
        options: { stationCount: 3, layerAGL: 90 },
        metrics: { stationCount: 3 },
      }),
      { label: 'B', seed: 7 }
    );

    const result = compareScenarios(a, b);

    expect(result.comparable).toBe(true);
    expect(result.warnings).toHaveLength(2);
    expect(result.warnings.every((item) => item.level === 'info')).toBe(true);
  });

  it('审批结论按 通过 > 有条件通过 > 驳回 排序', () => {
    const a = createScenarioSnapshot(makeNetwork({ approval: { status: 'rejected' } }), {
      label: 'A',
      seed: 7,
    });
    const b = createScenarioSnapshot(makeNetwork({ approval: { status: 'approved' } }), {
      label: 'B',
      seed: 7,
    });

    expect(rowOf(compareScenarios(a, b), 'approvalStatus').better).toBe('b');
    expect(rowOf(compareScenarios(b, a), 'approvalStatus').better).toBe('a');
  });

  it('格式化与差值单位一致', () => {
    expect(formatScenarioValue('percent', 0.876)).toBe('88%');
    expect(formatScenarioValue('minutes', 2.84)).toBe('2.8 min');
    expect(formatScenarioValue('status', 'conditional')).toBe('有条件通过');
    expect(formatScenarioValue('count', null)).toBe('—');

    expect(formatScenarioDelta('percent', 0.12)).toBe('+12 pt');
    expect(formatScenarioDelta('minutes', -0.4)).toBe('-0.4 min');
    expect(formatScenarioDelta('count', 2)).toBe('+2');
    expect(formatScenarioDelta('status', null)).toBe('—');
  });
});
