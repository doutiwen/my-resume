/**
 * 智能决策 · 可解释性与决策简报（第一阶段）
 * 把预检结果拆成“规则依据 → 实际指标 → 来源图斑”的可追溯链条，
 * 并生成可直接复制/汇报的文字简报。纯函数，无框架依赖。
 */
import {
  BOUNDARY_RULE,
  COMPLIANCE_LEVELS,
  COMPLIANCE_RULES,
  DISCLAIMER,
} from './landUse.js';
import { formatAreaHa, formatPercent } from './format.js';

const RULES_BY_KEY = new Map([
  ...COMPLIANCE_RULES.map((rule) => [rule.key, rule]),
  [BOUNDARY_RULE.key, BOUNDARY_RULE],
]);

/** 按占压类型汇总 overlay 图斑的来源图层与数量 */
function collectSources(overlayFeatures = []) {
  const map = new Map();
  for (const feature of overlayFeatures) {
    const overlay = feature?.properties?.overlay ?? {};
    const category = overlay.category || overlay.layerName || '未分类';
    if (!map.has(category)) {
      map.set(category, { featureCount: 0, layers: new Map() });
    }
    const entry = map.get(category);
    entry.featureCount += 1;
    const layerName = overlay.layerName || '核查图层';
    entry.layers.set(layerName, (entry.layers.get(layerName) ?? 0) + 1);
  }
  return map;
}

/** 某条规则证据的来源描述 */
function buildSource(key, sourceMap, { parcelName, areaLabel }) {
  if (key === BOUNDARY_RULE.key) {
    const insideCount = sourceMap.get(key)?.featureCount ?? 0;
    const rangeLabel = areaLabel === '拟用地' ? '拟用地范围' : areaLabel;
    return {
      sources: [
        { layerName: rangeLabel, name: parcelName || '', count: 1 },
        { layerName: '城镇开发边界', name: '', count: insideCount },
      ],
      sourceText: `${rangeLabel}与城镇开发边界比对（边界内图斑 ${insideCount} 个）`,
    };
  }

  const matched = sourceMap.get(key);
  if (!matched || !matched.featureCount) {
    return { sources: [], sourceText: '预检结果统计' };
  }
  const sources = [...matched.layers.entries()].map(([layerName, count]) => ({
    layerName,
    name: '',
    count,
  }));
  const layerText = sources.map((item) => item.layerName).join(' / ');
  return {
    sources,
    sourceText: `${layerText}（占压图斑 ${matched.featureCount} 个）`,
  };
}

/**
 * 构建决策依据链
 * @param {object} preflight 预检结果（conclusion / rows / overlayFeatures / parcelName / area / areaLabel / checkedCategories）
 */
export function buildEvidenceChain(preflight = {}) {
  const {
    conclusion = null,
    overlayFeatures = [],
    parcelName = '',
    area = 0,
    areaLabel = '拟用地',
    checkedCategories = [],
  } = preflight;

  const sourceMap = collectSources(overlayFeatures);
  const items = (conclusion?.items ?? []).map((item) => {
    const rule = RULES_BY_KEY.get(item.key);
    const source = buildSource(item.key, sourceMap, { parcelName, areaLabel });
    return {
      key: item.key,
      code: rule?.code ?? `R-${item.key}`,
      condition: rule?.condition ?? '占压面积 > 0',
      level: item.level,
      levelLabel: COMPLIANCE_LEVELS[item.level]?.label ?? item.level,
      message: item.message,
      actual: {
        area: item.area,
        areaText: item.areaText ?? formatAreaHa(item.area),
        ratio: item.ratio,
        ratioText: item.ratioText ?? formatPercent(item.ratio),
      },
      sources: source.sources,
      sourceText: source.sourceText,
    };
  });

  return {
    parcelName,
    area,
    areaText: formatAreaHa(area),
    areaLabel,
    checkedCategories: [...checkedCategories],
    items,
  };
}

/**
 * 生成决策简报：对象、范围、结论、综合得分、占压情况、主要依据、比选建议与声明
 * @param {object} preflight 预检结果
 * @param {{ comparison?: { summary?: string }, score?: { score: number, templateName?: string, gradeLabel?: string } }} options
 *   可选比选结论与多因子评分
 */
export function buildDecisionBrief(preflight = {}, options = {}) {
  const {
    parcelName = '',
    area = 0,
    areaLabel = '拟用地',
    conclusion = null,
    rows = [],
  } = preflight;
  const evidence = buildEvidenceChain(preflight);

  const lines = [];
  lines.push('用地选址合规预检 · 决策简报');
  lines.push(`预检对象：${parcelName || '未命名范围'}`);
  lines.push(`${areaLabel}面积：${formatAreaHa(area)}`);

  if (conclusion) {
    lines.push(`预检结论：${conclusion.levelLabel} — ${conclusion.title}`);
    lines.push(`结论摘要：${conclusion.summary}`);
  } else {
    lines.push('预检结论：尚未生成');
  }

  if (options.score) {
    lines.push(
      `综合得分：${Number(options.score.score).toFixed(1)} 分（${options.score.templateName ?? '均衡'}，评级：${options.score.gradeLabel ?? '—'}）`
    );
  }

  if (rows.length) {
    lines.push('占压情况：');
    for (const row of rows) {
      lines.push(`- ${row.key}：${row.areaText}（占${areaLabel} ${row.ratioText}）`);
    }
  } else {
    lines.push('占压情况：未占压任何核查图层');
  }

  if (evidence.items.length) {
    lines.push('主要依据：');
    evidence.items.forEach((item, index) => {
      lines.push(`${index + 1}. [${item.code}] ${item.message}`);
    });
  } else {
    lines.push('主要依据：未触发重点管控规则');
  }

  const comparisonSummary = options.comparison?.summary;
  if (comparisonSummary) {
    lines.push(`比选建议：${comparisonSummary}`);
  }

  lines.push(`说明：${conclusion?.disclaimer ?? DISCLAIMER}`);

  return {
    title: '用地选址合规预检 · 决策简报',
    text: lines.join('\n'),
    lines,
    evidence,
  };
}
