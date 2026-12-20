/**
 * 智能决策第四阶段 · What-if 情景与敏感性分析
 * 1. 规则剔除情景：假设不计入某一管控类型，结论等级与综合得分如何变化，找出关键制约因素；
 * 2. 权重模板敏感性：同一方案在不同角色权重模板下的得分区间。
 * 纯函数，复用合规规则与评分模型，所有推演结果都可复算。
 */
import { COMPLIANCE_LEVELS } from './landUse.js';
import { evaluateCompliance } from './compliance.js';
import { SCORE_TEMPLATES, evaluateSchemeScore, getScoreTemplate } from './scoring.js';

const KEY_ORDER = ['永久基本农田', '生态保护红线', '耕地', '林地', '草地', '城镇开发边界'];

function round1(value) {
  return Math.round((Number(value) + Number.EPSILON) * 10) / 10;
}

function signed(value) {
  const rounded = round1(value);
  const sign = rounded > 0 ? '+' : '';
  return `${sign}${rounded.toFixed(1)}`;
}

function levelOrderOf(conclusion) {
  return COMPLIANCE_LEVELS[conclusion?.level]?.order ?? 0;
}

/**
 * 生成敏感性分析结果
 * @param {object} preflight 预检结果（conclusion / rows / area / areaLabel）
 * @param {{ checkedCategories?: string[], templateId?: string }} options
 */
export function buildSensitivityAnalysis(preflight = {}, options = {}) {
  const { conclusion = null, rows = [], area = 0, areaLabel = '拟用地' } = preflight;
  const checkedCategories = [...(options.checkedCategories ?? [])];
  const template = getScoreTemplate(options.templateId);
  const baselineScore = evaluateSchemeScore(preflight, { templateId: template.id });
  const baselineOrder = levelOrderOf(conclusion);

  // 只要当前占压明细或结论里出现过的类别，都值得做一次“剔除后会怎样”的推演
  const presentKeys = new Set([
    ...rows.map((row) => row.key),
    ...(conclusion?.items ?? []).map((item) => item.key),
  ]);
  const keys = [
    ...KEY_ORDER.filter((key) => presentKeys.has(key)),
    ...[...presentKeys].filter((key) => !KEY_ORDER.includes(key)),
  ];

  const ruleScenarios = keys.map((key) => {
    const nextRows = rows.filter((row) => row.key !== key);
    const nextChecked =
      key === '城镇开发边界'
        ? checkedCategories.filter((item) => item !== key)
        : checkedCategories;
    const nextConclusion = evaluateCompliance(nextRows, {
      parcelArea: area,
      checked: nextChecked,
      areaLabel,
    });
    const nextScore = evaluateSchemeScore(
      { ...preflight, rows: nextRows, conclusion: nextConclusion },
      { templateId: template.id }
    );
    const nextOrder = levelOrderOf(nextConclusion);
    const scoreDelta = round1(nextScore.score - baselineScore.score);

    return {
      key,
      actionLabel: key === '城镇开发边界' ? '不核查城镇开发边界' : `剔除${key}占压`,
      conclusion: nextConclusion,
      level: nextConclusion.level,
      levelLabel: nextConclusion.levelLabel,
      score: nextScore.score,
      gradeLabel: nextScore.gradeLabel,
      scoreDelta,
      scoreDeltaText: signed(scoreDelta),
      levelImproved: nextOrder < baselineOrder,
      levelWorsened: nextOrder > baselineOrder,
      critical: false,
    };
  });

  // 关键制约因素：优先取能让合规等级下降的情景，否则取得分改善最大的情景
  let criticalFactor = null;
  if (!conclusion) {
    criticalFactor = null;
  } else {
    const improving = ruleScenarios.filter((item) => item.levelImproved);
    if (improving.length) {
      criticalFactor = improving.slice().sort((a, b) => b.scoreDelta - a.scoreDelta)[0];
    } else {
      const positive = ruleScenarios
        .filter((item) => item.scoreDelta > 0)
        .sort((a, b) => b.scoreDelta - a.scoreDelta);
      criticalFactor = positive[0] ?? null;
    }
  }
  if (criticalFactor) criticalFactor.critical = true;

  const templateScenarios = SCORE_TEMPLATES.map((item) => {
    const result = evaluateSchemeScore(preflight, { templateId: item.id });
    const delta = round1(result.score - baselineScore.score);
    return {
      templateId: item.id,
      templateName: item.name,
      score: result.score,
      gradeLabel: result.gradeLabel,
      gradeTone: result.gradeTone,
      delta,
      deltaText: signed(delta),
      active: item.id === template.id,
    };
  });
  const scores = templateScenarios.map((item) => item.score);
  const minScore = Math.min(...scores);
  const maxScore = Math.max(...scores);

  let summary;
  if (!conclusion) {
    summary = '请先完成预检后再进行敏感性分析。';
  } else {
    const parts = [];
    if (!ruleScenarios.length) {
      parts.push('未触发重点管控规则，无规则剔除情景');
    } else if (criticalFactor) {
      const change = criticalFactor.levelImproved
        ? `等级由「${conclusion.levelLabel}」变为「${criticalFactor.levelLabel}」`
        : `得分提升 ${criticalFactor.scoreDelta.toFixed(1)} 分`;
      parts.push(
        `${criticalFactor.key} 是当前关键制约因素：${criticalFactor.actionLabel}后${change}，得分 ${baselineScore.score.toFixed(1)} → ${criticalFactor.score.toFixed(1)}`
      );
    } else {
      parts.push('当前情景下未发现能显著改善结论或得分的单一管控因素');
    }
    parts.push(
      `权重模板敏感性：得分区间 ${minScore.toFixed(1)}–${maxScore.toFixed(1)} 分，当前「${template.name}」模板下为 ${baselineScore.score.toFixed(1)} 分`
    );
    summary = `${parts.join('；')}。`;
  }

  return {
    baseline: {
      level: conclusion?.level ?? 'pass',
      levelLabel: conclusion?.levelLabel ?? COMPLIANCE_LEVELS.pass.label,
      score: baselineScore.score,
      scoreText: baselineScore.score.toFixed(1),
      templateId: template.id,
      templateName: template.name,
      conclusion,
    },
    ruleScenarios,
    templateScenarios,
    criticalFactor,
    templateRange: {
      minScore,
      maxScore,
      minText: minScore.toFixed(1),
      maxText: maxScore.toFixed(1),
    },
    summary,
  };
}
