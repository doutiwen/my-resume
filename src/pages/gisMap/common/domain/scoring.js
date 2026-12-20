/**
 * 智能决策第二阶段 · 多因子评分
 * 把预检结论与占压指标换算成 0–100 的综合得分，
 * 支持角色权重模板与逐项扣分贡献，所有计算透明可解释。
 * 注意：权重与评级为演示口径，仅用于方案比选参考，不构成正式评价结论。
 */
import { COMPLIANCE_LEVELS } from './landUse.js';
import { formatPercent } from './format.js';

/** 评分因子定义（key 与业务字典/结论项对齐） */
export const SCORE_FACTORS = [
  { key: 'level', label: '合规等级' },
  { key: '永久基本农田', label: '占永久基本农田' },
  { key: '生态保护红线', label: '占生态保护红线' },
  { key: '耕地', label: '占耕地' },
  { key: '城镇开发边界', label: '城镇开发边界外' },
];

/** 角色权重模板：每套权重合计 100 */
export const SCORE_TEMPLATES = [
  {
    id: 'balanced',
    name: '均衡',
    description: '兼顾合规等级与各类占压要素',
    weights: { level: 20, 永久基本农田: 30, 生态保护红线: 25, 耕地: 15, 城镇开发边界: 10 },
  },
  {
    id: 'farmland',
    name: '耕地保护优先',
    description: '提高永久基本农田与耕地占压权重',
    weights: { level: 20, 永久基本农田: 38, 生态保护红线: 12, 耕地: 20, 城镇开发边界: 10 },
  },
  {
    id: 'ecology',
    name: '生态优先',
    description: '提高生态保护红线占压权重',
    weights: { level: 20, 永久基本农田: 18, 生态保护红线: 42, 耕地: 10, 城镇开发边界: 10 },
  },
  {
    id: 'development',
    name: '发展优先',
    description: '更关注是否位于城镇开发边界内',
    weights: { level: 15, 永久基本农田: 22, 生态保护红线: 18, 耕地: 10, 城镇开发边界: 35 },
  },
];

export const DEFAULT_SCORE_TEMPLATE = 'balanced';

/** 合规等级对应的扣分比例：禁止类必然重扣 */
const LEVEL_PENALTY = {
  prohibited: 1,
  restricted: 0.7,
  attention: 0.35,
  pass: 0,
};

function round1(value) {
  return Math.round((Number(value) + Number.EPSILON) * 10) / 10;
}

function clamp01(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function getScoreTemplate(id = DEFAULT_SCORE_TEMPLATE) {
  return SCORE_TEMPLATES.find((template) => template.id === id) ?? SCORE_TEMPLATES[0];
}

/** 占压清单里某类型的面积占比；缺 ratio 时退化为 area / 总面积 */
function rowRatioOf(preflight, key) {
  const row = (preflight?.rows ?? []).find((item) => item.key === key);
  if (!row) return 0;
  if (Number.isFinite(Number(row.ratio))) return clamp01(Number(row.ratio));
  const total = Number(preflight?.area) || 0;
  if (total > 0) return clamp01((Number(row.area) || 0) / total);
  return 0;
}

/** 城镇开发边界外占比来自合规结论中的补充提示项 */
function boundaryOutsideRatioOf(preflight) {
  const item = (preflight?.conclusion?.items ?? []).find((entry) => entry.key === '城镇开发边界');
  if (!item) return 0;
  if (Number.isFinite(Number(item.ratio))) return clamp01(Number(item.ratio));
  const total = Number(preflight?.area) || 0;
  if (total > 0) return clamp01((Number(item.area) || 0) / total);
  return 0;
}

function gradeOf(score) {
  if (score >= 85) return { label: '优', tone: 'good' };
  if (score >= 70) return { label: '良', tone: 'good' };
  if (score >= 55) return { label: '一般', tone: 'attention' };
  if (score >= 40) return { label: '较差', tone: 'warn' };
  return { label: '差', tone: 'bad' };
}

/**
 * 计算综合得分与分项贡献
 * @param {object} preflight 预检结果（conclusion / rows / area）
 * @param {{ templateId?: string }} options 权重模板
 */
export function evaluateSchemeScore(preflight = {}, options = {}) {
  const template = getScoreTemplate(options.templateId);
  const level = preflight?.conclusion?.level;
  const ratios = {
    level: LEVEL_PENALTY[level] ?? 0,
    永久基本农田: rowRatioOf(preflight, '永久基本农田'),
    生态保护红线: rowRatioOf(preflight, '生态保护红线'),
    耕地: rowRatioOf(preflight, '耕地'),
    城镇开发边界: boundaryOutsideRatioOf(preflight),
  };

  const rawFactors = SCORE_FACTORS.map((factor) => {
    const ratio = ratios[factor.key] ?? 0;
    const weight = Number(template.weights[factor.key]) || 0;
    return {
      key: factor.key,
      label: factor.label,
      ratio,
      ratioText: formatPercent(ratio),
      weight,
      deduction: ratio * weight,
    };
  });

  const rawTotal = rawFactors.reduce((sum, factor) => sum + factor.deduction, 0);
  const score = round1(Math.max(0, Math.min(100, 100 - rawTotal)));
  const factors = rawFactors.map((factor) => {
    const deduction = round1(factor.deduction);
    return {
      ...factor,
      deduction,
      deductionText: deduction > 0 ? `-${deduction.toFixed(1)}` : '0.0',
    };
  });

  const topDeductions = factors
    .filter((factor) => factor.deduction > 0)
    .sort((a, b) => b.deduction - a.deduction)
    .slice(0, 2);
  const grade = gradeOf(score);
  const summary = topDeductions.length
    ? `综合得分 ${score.toFixed(1)} 分（${template.name}）：主要扣分来自${topDeductions
        .map((factor) => `${factor.label}（-${factor.deduction.toFixed(1)}）`)
        .join('、')}。`
    : `各因子均未扣分，综合得分 ${score.toFixed(1)} 分（${template.name}）。`;

  return {
    templateId: template.id,
    templateName: template.name,
    weights: { ...template.weights },
    score,
    grade: grade.label,
    gradeLabel: grade.label,
    gradeTone: grade.tone,
    factors,
    totalDeduction: round1(rawTotal),
    summary,
    levelLabel: COMPLIANCE_LEVELS[level]?.label ?? COMPLIANCE_LEVELS.pass.label,
  };
}
