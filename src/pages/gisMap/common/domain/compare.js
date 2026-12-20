/**
 * 双方案比选
 * 输入两份已完成的预检方案摘要（含结论与占压明细），输出逐项对比指标与推荐结论。
 * 纯函数，不依赖 Vue 与地图引擎，便于单测。
 */
import { COMPLIANCE_LEVELS } from './landUse.js';
import { formatAreaHa } from './format.js';
import { evaluateSchemeScore, getScoreTemplate } from './scoring.js';

const SENSITIVE_METRICS = [
  { key: '永久基本农田', label: '占永久基本农田' },
  { key: '生态保护红线', label: '占生态保护红线' },
  { key: '耕地', label: '占耕地' },
];

function levelOf(scheme) {
  const level = scheme?.conclusion?.level;
  return COMPLIANCE_LEVELS[level] ? level : 'pass';
}

function levelOrderOf(scheme) {
  return COMPLIANCE_LEVELS[levelOf(scheme)]?.order ?? 0;
}

function levelLabelOf(scheme) {
  return scheme?.conclusion?.levelLabel ?? COMPLIANCE_LEVELS[levelOf(scheme)].label;
}

/** 占压明细里某类型的面积（平方米），没有则 0 */
function rowAreaOf(scheme, key) {
  const row = (scheme?.rows ?? []).find((item) => item.key === key);
  return Number(row?.area) > 0 ? Number(row.area) : 0;
}

/** 城镇开发边界外面积：来自结论里的补充提示项，未勾选该图层时视为 0 */
function boundaryOutsideAreaOf(scheme) {
  const item = (scheme?.conclusion?.items ?? []).find((entry) => entry.key === '城镇开发边界');
  return Number(item?.area) > 0 ? Number(item.area) : 0;
}

/** 由低到高排列的比较元组：等级 → 严格管控占压 → 耕地 → 边界外 */
function rankTupleOf(scheme) {
  const strictArea = rowAreaOf(scheme, '永久基本农田') + rowAreaOf(scheme, '生态保护红线');
  return [levelOrderOf(scheme), strictArea, rowAreaOf(scheme, '耕地'), boundaryOutsideAreaOf(scheme)];
}

function compareTuple(a, b) {
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] === b[i]) continue;
    return a[i] < b[i] ? -1 : 1;
  }
  return 0;
}

/** 单项指标比较：数值越小越优，相等则不标记 */
function betterByValue(aValue, bValue) {
  if (aValue === bValue) return null;
  return aValue < bValue ? 'A' : 'B';
}

/** 单项指标比较：得分越高越优，相等则不标记 */
function betterByHigher(aValue, bValue) {
  if (aValue === bValue) return null;
  return aValue > bValue ? 'A' : 'B';
}

/**
 * 对比两个方案
 * 先以合规等级为硬约束（禁止类永远劣于非禁止类），同等级内再比较加权综合得分；
 * 权重模板变化会影响同等级方案的推荐结论。
 * @param {{parcelName?: string, area?: number, areaText?: string, conclusion?: object, rows?: Array}} schemeA
 * @param {{parcelName?: string, area?: number, areaText?: string, conclusion?: object, rows?: Array}} schemeB
 * @param {{ templateId?: string }} options
 */
export function compareSchemes(schemeA = {}, schemeB = {}, options = {}) {
  const template = getScoreTemplate(options.templateId);
  const scoreA = evaluateSchemeScore(schemeA, { templateId: template.id });
  const scoreB = evaluateSchemeScore(schemeB, { templateId: template.id });
  const metrics = [];

  metrics.push({
    key: 'level',
    label: '合规等级',
    aText: levelLabelOf(schemeA),
    bText: levelLabelOf(schemeB),
    better: betterByValue(levelOrderOf(schemeA), levelOrderOf(schemeB)),
  });

  metrics.push({
    key: 'score',
    label: '综合得分',
    aText: `${scoreA.score.toFixed(1)} 分`,
    bText: `${scoreB.score.toFixed(1)} 分`,
    better: betterByHigher(scoreA.score, scoreB.score),
  });

  for (const def of SENSITIVE_METRICS) {
    const aArea = rowAreaOf(schemeA, def.key);
    const bArea = rowAreaOf(schemeB, def.key);
    metrics.push({
      key: def.key,
      label: def.label,
      aText: formatAreaHa(aArea),
      bText: formatAreaHa(bArea),
      better: betterByValue(aArea, bArea),
    });
  }

  const aOutside = boundaryOutsideAreaOf(schemeA);
  const bOutside = boundaryOutsideAreaOf(schemeB);
  metrics.push({
    key: '城镇开发边界外',
    label: '位于城镇开发边界外',
    aText: formatAreaHa(aOutside),
    bText: formatAreaHa(bOutside),
    better: betterByValue(aOutside, bOutside),
  });

  metrics.push({
    key: 'area',
    label: '预检范围面积',
    aText: schemeA.areaText ?? formatAreaHa(schemeA.area ?? 0),
    bText: schemeB.areaText ?? formatAreaHa(schemeB.area ?? 0),
    better: null,
  });

  // 硬约束：合规等级优先；同等级内用加权综合得分，再退化为原始指标元组
  let cmp = levelOrderOf(schemeA) - levelOrderOf(schemeB);
  if (cmp === 0 && scoreA.score !== scoreB.score) {
    cmp = scoreA.score > scoreB.score ? -1 : 1;
  }
  if (cmp === 0) {
    cmp = compareTuple(rankTupleOf(schemeA), rankTupleOf(schemeB));
  }

  let recommendation = 'tie';
  let winnerLabel = '持平';
  let summary = '两方案在合规等级与主要占压指标上持平，建议结合其他因素综合判断。';

  if (cmp !== 0) {
    recommendation = cmp < 0 ? 'A' : 'B';
    winnerLabel = `方案 ${recommendation}`;
    const winner = recommendation === 'A' ? schemeA : schemeB;
    const loser = recommendation === 'A' ? schemeB : schemeA;
    const loserLabel = `方案 ${recommendation === 'A' ? 'B' : 'A'}`;
    const winnerScore = recommendation === 'A' ? scoreA : scoreB;
    const loserScore = recommendation === 'A' ? scoreB : scoreA;
    const scoreText = `${winnerScore.score.toFixed(1)} 分 vs ${loserScore.score.toFixed(1)} 分（${template.name}）`;

    let reason = '';
    if (levelOrderOf(winner) !== levelOrderOf(loser)) {
      reason = `合规等级为「${levelLabelOf(winner)}」，${loserLabel}为「${levelLabelOf(loser)}」；综合得分 ${scoreText}`;
    } else {
      const winnerMetric = metrics.find(
        (metric) =>
          metric.key !== 'level' &&
          metric.key !== 'score' &&
          metric.key !== 'area' &&
          metric.better === recommendation
      );
      const metricReason = winnerMetric
        ? `${winnerMetric.label}更少（${
            recommendation === 'A' ? winnerMetric.aText : winnerMetric.bText
          } vs ${recommendation === 'A' ? winnerMetric.bText : winnerMetric.aText}）`
        : '';
      reason = `综合得分 ${scoreText}${metricReason ? `；${metricReason}` : ''}`;
    }
    summary = `${winnerLabel}更优：${reason}。`;
  }

  return {
    recommendation,
    winnerLabel,
    summary,
    metrics,
    scores: { A: scoreA, B: scoreB },
    templateName: template.name,
  };
}
