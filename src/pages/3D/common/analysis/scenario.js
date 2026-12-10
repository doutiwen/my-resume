/**
 * 方案快照与对比
 *
 * 为什么单独一层：控制台方案槽、A/B 对比弹窗、方案卡三处都要读同一份摘要。
 * 若各自去 network 里挖字段，口径迟早会漂；这里把"哪些指标、谁更优、差额多少"锁死。
 *
 * 快照持有 network 引用，但摘要值在创建时全部固化：
 *   - 航路路径有几十条、每条上百个点，复制一份既浪费内存，也容易和实时网络脱节；
 *   - 摘要固化后，后续重新规划只改当前网络，不会污染已保存的 A/B。
 *
 * 零 three.js 依赖，可直接进 Worker 或单测。
 */

/** 对比行定义：format 决定展示与差值精度，direction 决定"哪边更优" */
export const SCENARIO_METRICS = [
  { key: 'coverage', label: '覆盖率', format: 'percent', direction: 'higher' },
  { key: 'avgMinutes', label: '平均时效', format: 'minutes', direction: 'lower' },
  { key: 'p90Minutes', label: 'P90 时效', format: 'minutes', direction: 'lower' },
  { key: 'conflictCount', label: '航路冲突', format: 'count', direction: 'lower' },
  { key: 'rejectedCount', label: '驳回航路', format: 'count', direction: 'lower' },
  { key: 'passedRate', label: '审批通过率', format: 'percent', direction: 'higher' },
  { key: 'stationCount', label: '起降点', format: 'count', direction: 'neutral' },
  { key: 'demandCount', label: '需求点', format: 'count', direction: 'neutral' },
  { key: 'approvalStatus', label: '审批结论', format: 'status', direction: 'rank' },
];

export const SCENARIO_STATUS_LABEL = {
  approved: '审批通过',
  conditional: '有条件通过',
  rejected: '审批驳回',
};

/** 审批结论的优劣次序：通过 > 有条件通过 > 驳回 */
const STATUS_RANK = { approved: 2, conditional: 1, rejected: 0 };

/** 浮点噪声容忍度：低于这个差值视为持平，避免 99.98% 与 100% 被标成"更优" */
const EPSILON = { percent: 0.0005, minutes: 0.05, count: 0 };

/**
 * 固化一份方案快照
 * @param {object} network createLowAltitudeNetwork() 的产物
 * @param {object} [meta] label / seed
 */
export function createScenarioSnapshot(network, meta = {}) {
  if (!network?.metrics || !network.approval) return null;

  const metrics = network.metrics;
  return {
    label: meta.label || '未命名方案',
    seed: Number.isFinite(meta.seed) ? meta.seed : null,
    savedAt: meta.savedAt ?? Date.now(),
    options: {
      stationCount: network.options.stationCount,
      layerAGL: network.options.layerAGL,
      demandCount: network.options.demandCount,
    },
    metrics: {
      coverage: metrics.coverage,
      avgMinutes: metrics.avgMinutes,
      p90Minutes: metrics.p90Minutes,
      conflictCount: metrics.conflictCount,
      passedRate: metrics.passedRate,
      rejectedCount: metrics.rejectedCount,
      routeCount: metrics.routeCount,
      stationCount: metrics.stationCount,
      demandCount: metrics.demandCount,
      maxMinutes: metrics.maxMinutes,
    },
    approval: {
      status: network.approval.status,
      rejectedCount: network.approval.rejectedCount,
      warningCount: network.approval.warningCount,
      issueCount: network.approval.issues?.length ?? 0,
    },
    network,
  };
}

/** 方案槽上的一行摘要：90m · 3 站 · 24 需求 */
export function describeScenario(snapshot) {
  if (!snapshot) return '';
  const { layerAGL } = snapshot.options;
  // 站数 / 需求数取网络实际值：事件会减少在服务站，槽上的数字必须和对比表一致
  const stationCount = snapshot.metrics?.stationCount ?? snapshot.options.stationCount;
  const demandCount = snapshot.metrics?.demandCount ?? snapshot.options.demandCount;
  return `${layerAGL}m · ${stationCount} 站 · ${demandCount} 需求`;
}

/**
 * 指标取值
 * approvalStatus 不是数值，单独从 approval 里取，保证对比行与 HUD 同源
 */
function readMetric(snapshot, key) {
  if (key === 'approvalStatus') return snapshot.approval?.status ?? null;
  return snapshot.metrics?.[key] ?? null;
}

/** 指标格式化：对比弹窗、方案卡共用一套写法 */
export function formatScenarioValue(format, value) {
  if (value == null || (typeof value === 'number' && !Number.isFinite(value))) return '—';

  if (format === 'percent') return `${Math.round(value * 100)}%`;
  if (format === 'minutes') return `${value.toFixed(1)} min`;
  if (format === 'count') return String(Math.round(value));
  if (format === 'status') return SCENARIO_STATUS_LABEL[value] || '—';
  return String(value);
}

/** 差值展示：百分比按"百分点"展示，避免被误读成相对变化 */
export function formatScenarioDelta(format, delta) {
  if (delta == null || !Number.isFinite(delta)) return '—';

  const sign = delta > 0 ? '+' : '';
  if (format === 'percent') return `${sign}${Math.round(delta * 100)} pt`;
  if (format === 'minutes') return `${sign}${delta.toFixed(1)} min`;
  if (format === 'count') return `${sign}${Math.round(delta)}`;
  return '—';
}

/**
 * 判断哪边更优
 * 返回 'a' | 'b' | null（持平或不参与比较）
 */
function judgeBetter(def, aValue, bValue) {
  if (def.direction === 'rank') {
    const aRank = STATUS_RANK[aValue] ?? -1;
    const bRank = STATUS_RANK[bValue] ?? -1;
    if (aRank === bRank) return null;
    return aRank > bRank ? 'a' : 'b';
  }

  if (def.direction === 'neutral') return null;
  if (typeof aValue !== 'number' || typeof bValue !== 'number') return null;

  const epsilon = EPSILON[def.format] ?? 0;
  const delta = bValue - aValue;
  if (Math.abs(delta) <= epsilon) return null;

  const bIsLarger = delta > 0;
  return (def.direction === 'higher') === bIsLarger ? 'b' : 'a';
}

/**
 * 两个方案的对比结果
 *
 * 跨种子 / 不同需求数是"错误级"警告：这两类差异会让覆盖率与时效失去可比性，
 * 仍允许对比（用户可能就是想看不同城市的形态），但必须把话说明白。
 * 离地高度、起降点数量不同属于"对比变量"，只做提示不阻止。
 */
export function compareScenarios(a, b) {
  if (!a || !b) return null;

  const warnings = [];

  if (a.seed != null && b.seed != null && a.seed !== b.seed) {
    warnings.push({
      level: 'error',
      title: '城市种子不同',
      message: `A 为 seed ${a.seed}，B 为 seed ${b.seed}：两份方案建立在不同城市上，覆盖率与时效不能直接横比。`,
    });
  }

  if (a.metrics.demandCount !== b.metrics.demandCount) {
    warnings.push({
      level: 'error',
      title: '需求点数量不同',
      message: `A 为 ${a.metrics.demandCount} 个需求点，B 为 ${b.metrics.demandCount} 个：覆盖率分母与审批通过率口径不一致。`,
    });
  }

  if (a.metrics.stationCount !== b.metrics.stationCount) {
    warnings.push({
      level: 'info',
      title: '起降点数量不同',
      message: `A 为 ${a.metrics.stationCount} 站，B 为 ${b.metrics.stationCount} 站：这是本次对比的自变量。`,
    });
  }

  if (a.options.layerAGL !== b.options.layerAGL) {
    warnings.push({
      level: 'info',
      title: '离地高度不同',
      message: `A 为 ${a.options.layerAGL}m，B 为 ${b.options.layerAGL}m：不同高度层的可飞空域与避障结果不同。`,
    });
  }

  const rows = SCENARIO_METRICS.map((def) => {
    const aValue = readMetric(a, def.key);
    const bValue = readMetric(b, def.key);
    const numeric = typeof aValue === 'number' && typeof bValue === 'number';
    return {
      ...def,
      a: aValue,
      b: bValue,
      delta: numeric ? bValue - aValue : null,
      better: judgeBetter(def, aValue, bValue),
    };
  });

  return {
    rows,
    warnings,
    // 存在错误级警告时，"更优"标记仍然给出，但 UI 必须展示不可比提示
    comparable: warnings.every((item) => item.level !== 'error'),
  };
}
