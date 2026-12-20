/**
 * 用地选址合规规则引擎
 * 输入聚合后的占压统计表（按 category 分组）与拟用地面积，
 * 输出综合结论、逐条提示与可读摘要。纯函数，无地图与框架依赖。
 */
import {
  BOUNDARY_RULE,
  COMPLIANCE_LEVELS,
  COMPLIANCE_RULES,
  DISCLAIMER,
} from './landUse.js';
import { formatAreaHa, formatPercent } from './format.js';

/** 面积触发阈值（平方米）：过滤布尔运算产生的极小碎片 */
const AREA_EPSILON = 1e-3;

/** 边界外面积占比触发阈值：小于 0.1% 视为浮点误差或可忽略碎片 */
const BOUNDARY_OUTSIDE_RATIO = 0.001;

/** 各等级对应的建议措辞 */
const SUGGESTIONS = {
  prohibited: '建议调整选址方案',
  restricted: '建议进一步论证或调整方案',
  attention: '建议按要求补充相关手续或说明',
};

function levelOrder(level) {
  return COMPLIANCE_LEVELS[level]?.order ?? 0;
}

/** 统计表按 key 合并面积；同一类可能来自多个碎片行 */
function combineRowAreas(rows) {
  const areas = new Map();
  for (const row of rows ?? []) {
    const key = String(row?.key ?? '').trim();
    if (!key) continue;
    const area = Number(row.area);
    if (!Number.isFinite(area) || area <= 0) continue;
    areas.set(key, (areas.get(key) ?? 0) + area);
  }
  return areas;
}

/** 生成一条合规提示项，面积与占比在这里一次性格式化 */
function buildItem(rule, area, parcelArea, areaLabel) {
  const ratio = parcelArea > 0 ? area / parcelArea : 0;
  const areaText = formatAreaHa(area);
  const ratioText = formatPercent(ratio);
  return {
    key: rule.key,
    level: rule.level,
    area,
    ratio,
    areaText,
    ratioText,
    shortLabel: rule.shortLabel,
    message: rule.message({ area, areaText, ratio, ratioText, areaLabel }),
  };
}

const SUMMARY_TITLES = {
  permanentFarmland: '占用永久基本农田，建议调整选址',
  ecoRedline: '涉及生态保护红线，建议调整选址',
  prohibited: '触发重大管控要素，建议调整选址',
  restricted: '触发限制性管控要求',
  attention: '需补充手续或说明',
  pass: '未触发重点管控要素',
};

/** 总评标题：优先说明最关键的触发项 */
function buildTitle(level, items) {
  if (level === 'pass') return SUMMARY_TITLES.pass;
  if (level === 'prohibited') {
    if (items[0]?.key === '永久基本农田') return SUMMARY_TITLES.permanentFarmland;
    if (items[0]?.key === '生态保护红线') return SUMMARY_TITLES.ecoRedline;
    return SUMMARY_TITLES.prohibited;
  }
  return SUMMARY_TITLES[level] ?? SUMMARY_TITLES.attention;
}

/**
 * 评估用地预检结果
 * @param {Array<{key: string, area: number}>} rows 聚合后的占压统计表（面积为平方米）
 * @param {{
 *   parcelArea: number,   // 预检范围面积（平方米）；默认即拟用地面积
 *   checked?: string[],   // 已勾选的核查类型（category 名称）；用于判断是否核查了城镇开发边界
 *   areaLabel?: string    // 面积口径称呼，默认“拟用地”；开启外扩安全距离时可传“核查范围”
 * }} options
 */
export function evaluateCompliance(rows = [], options = {}) {
  const parcelArea = Number(options.parcelArea) || 0;
  const checked = new Set(options.checked ?? []);
  const areaLabel = options.areaLabel || '拟用地';
  const rowAreas = combineRowAreas(rows);

  const items = [];

  for (const rule of COMPLIANCE_RULES) {
    const area = rowAreas.get(rule.key) ?? 0;
    if (area > AREA_EPSILON) items.push(buildItem(rule, area, parcelArea, areaLabel));
  }

  // 城镇开发边界：只有勾选了该图层才判定“边界外”，避免未核查却给出提示
  if (checked.has(BOUNDARY_RULE.key)) {
    const inside = Math.min(rowAreas.get(BOUNDARY_RULE.key) ?? 0, parcelArea);
    const outside = Math.max(0, parcelArea - inside);
    if (outside > Math.max(AREA_EPSILON, parcelArea * BOUNDARY_OUTSIDE_RATIO)) {
      items.push(buildItem(BOUNDARY_RULE, outside, parcelArea, areaLabel));
    }
  }

  // 先按等级降序，同等级按面积降序，保证最关键的提示排在最前
  items.sort((a, b) => levelOrder(b.level) - levelOrder(a.level) || b.area - a.area);

  const level = items.length ? items[0].level : 'pass';
  const title = buildTitle(level, items);
  const parcelText = formatAreaHa(parcelArea);

  // 各类占压面积可能重叠（永久基本农田通常在耕地范围内），占比分别以预检范围面积为分母
  const summary = items.length
    ? `本次预检${areaLabel} ${parcelText}，${items
        .map((item) => `${item.shortLabel} ${item.areaText}（${item.ratioText}）`)
        .join('、')}，${SUGGESTIONS[level] ?? SUGGESTIONS.attention}。`
    : `本次预检${areaLabel} ${parcelText}，未占压重点管控要素，可进入下一步核查。`;

  return {
    level,
    levelLabel: COMPLIANCE_LEVELS[level]?.label ?? COMPLIANCE_LEVELS.pass.label,
    title,
    summary,
    items,
    parcelArea,
    disclaimer: DISCLAIMER,
  };
}
