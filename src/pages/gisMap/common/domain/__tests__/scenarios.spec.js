import { describe, it, expect } from 'vitest';
import { evaluateCompliance } from '../compliance.js';
import { buildSensitivityAnalysis } from '../scenarios.js';

const HA = 10000;

function preflightA() {
  const rows = [
    { key: '耕地', area: 100 * HA, ratio: 1 },
    { key: '永久基本农田', area: 68 * HA, ratio: 0.68 },
  ];
  const conclusion = evaluateCompliance(rows, {
    parcelArea: 100 * HA,
    checked: ['耕地', '永久基本农田', '城镇开发边界'],
  });
  return {
    parcelName: '示范项目 A 拟用地范围',
    area: 100 * HA,
    areaLabel: '拟用地',
    rows,
    conclusion,
  };
}

describe('智能决策组：What-if 情景与敏感性分析', () => {
  it('示例方案 A 的关键制约因素是永久基本农田，剔除后等级改善', () => {
    const result = buildSensitivityAnalysis(preflightA(), {
      checkedCategories: ['耕地', '永久基本农田', '城镇开发边界'],
      templateId: 'balanced',
    });

    expect(result.baseline).toMatchObject({
      level: 'prohibited',
      levelLabel: '禁止 / 重大管控',
      score: 34.6,
      scoreText: '34.6',
      templateName: '均衡',
    });
    expect(result.ruleScenarios.map((item) => item.key)).toEqual([
      '永久基本农田',
      '耕地',
      '城镇开发边界',
    ]);

    const farmland = result.ruleScenarios.find((item) => item.key === '永久基本农田');
    expect(farmland).toMatchObject({
      actionLabel: '剔除永久基本农田占压',
      level: 'attention',
      levelLabel: '需补充手续',
      score: 68,
      scoreDelta: 33.4,
      scoreDeltaText: '+33.4',
      levelImproved: true,
      critical: true,
    });
    expect(result.criticalFactor.key).toBe('永久基本农田');
    expect(result.summary).toContain('永久基本农田 是当前关键制约因素');
    expect(result.summary).toContain('等级由「禁止 / 重大管控」变为「需补充手续」');

    const cultivated = result.ruleScenarios.find((item) => item.key === '耕地');
    expect(cultivated.scoreDelta).toBe(15);
    expect(cultivated.levelImproved).toBe(false);
    expect(cultivated.critical).toBe(false);
  });

  it('城镇开发边界情景以“不核查该图层”为口径，得分提升来自权重', () => {
    const result = buildSensitivityAnalysis(preflightA(), {
      checkedCategories: ['耕地', '永久基本农田', '城镇开发边界'],
    });
    const boundary = result.ruleScenarios.find((item) => item.key === '城镇开发边界');
    expect(boundary.actionLabel).toBe('不核查城镇开发边界');
    expect(boundary.scoreDelta).toBe(10);
    expect(boundary.conclusion.items.some((item) => item.key === '城镇开发边界')).toBe(false);
  });

  it('权重模板敏感性覆盖四套模板并给出得分区间', () => {
    const result = buildSensitivityAnalysis(preflightA(), {
      checkedCategories: ['耕地', '永久基本农田', '城镇开发边界'],
      templateId: 'balanced',
    });
    expect(result.templateScenarios).toHaveLength(4);
    const byId = Object.fromEntries(result.templateScenarios.map((item) => [item.templateId, item]));
    expect(byId.balanced).toMatchObject({ score: 34.6, active: true, delta: 0 });
    expect(byId.farmland.score).toBe(24.2);
    expect(byId.ecology.score).toBe(47.8);
    expect(byId.development.score).toBe(25);
    expect(result.templateRange).toEqual({ minScore: 24.2, maxScore: 47.8, minText: '24.2', maxText: '47.8' });
    expect(result.summary).toContain('得分区间 24.2–47.8 分');
  });

  it('切换当前模板会改变基准得分与各项情景得分', () => {
    const result = buildSensitivityAnalysis(preflightA(), {
      checkedCategories: ['耕地', '永久基本农田', '城镇开发边界'],
      templateId: 'farmland',
    });
    expect(result.baseline.score).toBe(24.2);
    expect(result.baseline.templateName).toBe('耕地保护优先');
    expect(result.templateScenarios.find((item) => item.active).templateId).toBe('farmland');
    const farmland = result.ruleScenarios.find((item) => item.key === '永久基本农田');
    expect(farmland.scoreDelta).toBe(38.8);
  });

  it('未触发规则时无规则情景，模板得分保持一致', () => {
    const pass = {
      area: 50 * HA,
      rows: [],
      conclusion: evaluateCompliance([], { parcelArea: 50 * HA, checked: ['耕地'] }),
    };
    const result = buildSensitivityAnalysis(pass, { checkedCategories: ['耕地'] });
    expect(result.ruleScenarios).toEqual([]);
    expect(result.criticalFactor).toBeNull();
    expect(result.templateScenarios.every((item) => item.score === 100)).toBe(true);
    expect(result.summary).toContain('未触发重点管控规则，无规则剔除情景');
    expect(result.summary).toContain('得分区间 100.0–100.0 分');
  });

  it('缺少结论时安全返回待分析提示', () => {
    const result = buildSensitivityAnalysis({});
    expect(result.criticalFactor).toBeNull();
    expect(result.summary).toBe('请先完成预检后再进行敏感性分析。');
  });
});
