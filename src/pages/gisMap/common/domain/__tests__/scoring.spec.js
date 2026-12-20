import { describe, it, expect } from 'vitest';
import {
  DEFAULT_SCORE_TEMPLATE,
  SCORE_FACTORS,
  SCORE_TEMPLATES,
  evaluateSchemeScore,
  getScoreTemplate,
} from '../scoring.js';

const HA = 10000;

/** 模拟示例方案 A：禁止类 + 占基本农田 68% + 占耕地 100% + 位于边界外 100% */
function schemeA() {
  return {
    area: 100 * HA,
    rows: [
      { key: '耕地', area: 100 * HA, ratio: 1 },
      { key: '永久基本农田', area: 68 * HA, ratio: 0.68 },
    ],
    conclusion: {
      level: 'prohibited',
      levelLabel: '禁止 / 重大管控',
      items: [{ key: '城镇开发边界', ratio: 1, area: 100 * HA }],
    },
  };
}

/** 模拟示例方案 B：未触发规则 */
function schemeB() {
  return {
    area: 100 * HA,
    rows: [],
    conclusion: { level: 'pass', levelLabel: '未触发', items: [] },
  };
}

describe('智能决策组：多因子评分与权重模板', () => {
  it('四套权重模板每项权重完整且合计 100', () => {
    expect(SCORE_TEMPLATES).toHaveLength(4);
    expect(getScoreTemplate('unknown').id).toBe(DEFAULT_SCORE_TEMPLATE);
    for (const template of SCORE_TEMPLATES) {
      for (const factor of SCORE_FACTORS) {
        expect(template.weights[factor.key]).toBeGreaterThan(0);
      }
      const total = SCORE_FACTORS.reduce((sum, factor) => sum + template.weights[factor.key], 0);
      expect(total).toBe(100);
    }
  });

  it('示例方案 A 按均衡模板得 34.6 分，并给出逐项扣分与主要扣分项', () => {
    const score = evaluateSchemeScore(schemeA(), { templateId: 'balanced' });
    expect(score.templateName).toBe('均衡');
    expect(score.score).toBe(34.6);
    expect(score.totalDeduction).toBe(65.4);
    expect(score.gradeLabel).toBe('差');
    expect(score.gradeTone).toBe('bad');

    const byKey = Object.fromEntries(score.factors.map((factor) => [factor.key, factor]));
    expect(byKey.level.deduction).toBe(20);
    expect(byKey.永久基本农田.deduction).toBe(20.4);
    expect(byKey.生态保护红线.deduction).toBe(0);
    expect(byKey.耕地.deduction).toBe(15);
    expect(byKey.城镇开发边界.deduction).toBe(10);
    expect(score.summary).toContain('综合得分 34.6 分（均衡）');
    expect(score.summary).toContain('永久基本农田（-20.4）');
    expect(score.summary).toContain('合规等级（-20.0）');
  });

  it('示例方案 B 未触发任何扣分，得 100 分', () => {
    const score = evaluateSchemeScore(schemeB(), { templateId: 'balanced' });
    expect(score.score).toBe(100);
    expect(score.gradeLabel).toBe('优');
    expect(score.totalDeduction).toBe(0);
    expect(score.summary).toBe('各因子均未扣分，综合得分 100.0 分（均衡）。');
  });

  it('同一方案在不同模板下得分随权重变化', () => {
    const balanced = evaluateSchemeScore(schemeA(), { templateId: 'balanced' });
    const farmland = evaluateSchemeScore(schemeA(), { templateId: 'farmland' });
    const ecology = evaluateSchemeScore(schemeA(), { templateId: 'ecology' });
    expect(farmland.score).toBeLessThan(balanced.score);
    expect(ecology.score).toBeGreaterThan(balanced.score);
  });

  it('缺 ratio 时按面积与总面积折算，缺省结果安全返回 100 分', () => {
    const score = evaluateSchemeScore({
      area: 100 * HA,
      rows: [{ key: '耕地', area: 50 * HA }],
      conclusion: { level: 'attention', items: [] },
    });
    const cultivated = score.factors.find((factor) => factor.key === '耕地');
    expect(cultivated.ratio).toBe(0.5);
    expect(evaluateSchemeScore({}).score).toBe(100);
  });
});
