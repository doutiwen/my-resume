/**
 * 智能决策第三阶段 · 智能避让建议摘要
 * 只负责口径与建议文案：剩余面积、保留比例、减少面积与可行性判断。
 * 实际几何裁剪由 analysis 的 difference 算子完成。
 */
import { formatAreaHa, formatPercent } from './format.js';

/** 可选择的避让图层（与业务分类 key 对齐） */
export const AVOID_OPTIONS = [
  { key: '永久基本农田', label: '永久基本农田' },
  { key: '生态保护红线', label: '生态保护红线' },
  { key: '耕地', label: '耕地' },
];

/** 默认避让硬性管控要素，耕地留作可选（避让耕地通常意味着项目难以落地） */
export const DEFAULT_AVOID_CATEGORIES = ['永久基本农田', '生态保护红线'];

/** 剩余面积占原范围比例的分档阈值 */
export const RETAIN_THRESHOLDS = {
  sufficient: 0.8,
  partial: 0.5,
};

/**
 * 生成避让结果摘要
 * @param {{ originalArea?: number, remainingArea?: number, avoidCategories?: string[] }} options
 */
export function buildAvoidanceSummary(options = {}) {
  const originalArea = Number(options.originalArea) > 0 ? Number(options.originalArea) : 0;
  const remainingArea = Number(options.remainingArea) > 0 ? Number(options.remainingArea) : 0;
  const avoidCategories = [...(options.avoidCategories ?? [])];

  const remainingRatio = originalArea > 0 ? Math.max(0, Math.min(1, remainingArea / originalArea)) : 0;
  const reducedArea = Math.max(0, originalArea - remainingArea);
  const reducedRatio = originalArea > 0 ? reducedArea / originalArea : 0;
  const possible = remainingArea > 0;

  let tone = 'good';
  let advice;
  if (!possible) {
    tone = 'bad';
    advice = '当前范围全部位于需避让图层内，无法通过原地避让满足要求，建议扩界或另选位置。';
  } else if (remainingRatio >= RETAIN_THRESHOLDS.sufficient) {
    tone = 'good';
    advice = `避让后剩余面积 ${formatAreaHa(remainingArea)}（保留 ${formatPercent(remainingRatio)}），基本满足原选址规模，可进入比选确认。`;
  } else if (remainingRatio >= RETAIN_THRESHOLDS.partial) {
    tone = 'attention';
    advice = `避让后剩余面积 ${formatAreaHa(remainingArea)}（仅保留 ${formatPercent(remainingRatio)}），面积有所减少，需结合项目实际评估是否可接受。`;
  } else {
    tone = 'warn';
    advice = `避让后剩余面积 ${formatAreaHa(remainingArea)}（仅保留 ${formatPercent(remainingRatio)}），剩余面积明显不足，建议扩界或另选位置。`;
  }

  return {
    possible,
    tone,
    advice,
    originalArea,
    originalAreaText: formatAreaHa(originalArea),
    remainingArea,
    remainingAreaText: formatAreaHa(remainingArea),
    reducedArea,
    reducedAreaText: formatAreaHa(reducedArea),
    remainingRatio,
    remainingRatioText: formatPercent(remainingRatio),
    reducedRatio,
    reducedRatioText: formatPercent(reducedRatio),
    avoidCategories,
    avoidText: avoidCategories.join('、'),
  };
}
