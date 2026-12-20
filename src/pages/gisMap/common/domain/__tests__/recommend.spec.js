import { describe, it, expect } from 'vitest';
import {
  AVOID_OPTIONS,
  DEFAULT_AVOID_CATEGORIES,
  buildAvoidanceSummary,
} from '../recommend.js';

const HA = 10000;

describe('智能决策组：智能避让建议摘要', () => {
  it('默认避让永久基本农田与生态保护红线，耕地为可选项', () => {
    expect(AVOID_OPTIONS.map((item) => item.key)).toEqual(['永久基本农田', '生态保护红线', '耕地']);
    expect(DEFAULT_AVOID_CATEGORIES).toEqual(['永久基本农田', '生态保护红线']);
  });

  it('剩余比例充足时给出可进入比选的建议', () => {
    const result = buildAvoidanceSummary({
      originalArea: 100 * HA,
      remainingArea: 92 * HA,
      avoidCategories: ['永久基本农田'],
    });
    expect(result.possible).toBe(true);
    expect(result.tone).toBe('good');
    expect(result.remainingAreaText).toBe('92.00 公顷');
    expect(result.remainingRatioText).toBe('92.0%');
    expect(result.reducedAreaText).toBe('8.00 公顷');
    expect(result.advice).toContain('基本满足原选址规模');
    expect(result.avoidText).toBe('永久基本农田');
  });

  it('剩余比例中等时提示需评估，偏低时提示扩界或另选', () => {
    const partial = buildAvoidanceSummary({ originalArea: 100 * HA, remainingArea: 60 * HA });
    expect(partial.tone).toBe('attention');
    expect(partial.advice).toContain('需结合项目实际评估');

    const low = buildAvoidanceSummary({ originalArea: 100 * HA, remainingArea: 32 * HA });
    expect(low.tone).toBe('warn');
    expect(low.remainingRatioText).toBe('32.0%');
    expect(low.advice).toContain('建议扩界或另选位置');
  });

  it('完全被占压时标记不可避让', () => {
    const result = buildAvoidanceSummary({
      originalArea: 100 * HA,
      remainingArea: 0,
      avoidCategories: ['永久基本农田', '耕地'],
    });
    expect(result.possible).toBe(false);
    expect(result.tone).toBe('bad');
    expect(result.remainingAreaText).toBe('0.00 公顷');
    expect(result.advice).toContain('无法通过原地避让满足要求');
  });

  it('原始面积为 0 时安全退化，占比为 0', () => {
    const result = buildAvoidanceSummary({});
    expect(result.possible).toBe(false);
    expect(result.remainingRatio).toBe(0);
    expect(result.remainingRatioText).toBe('0.0%');
  });
});
