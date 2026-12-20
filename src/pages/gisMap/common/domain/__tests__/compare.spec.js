import { describe, it, expect } from 'vitest';
import { compareSchemes } from '../compare.js';

const HA = 10000;

const scheme = (overrides = {}) => ({
  parcelName: overrides.parcelName ?? '示例地块',
  area: overrides.area ?? 10 * HA,
  rows: overrides.rows ?? [],
  conclusion: overrides.conclusion ?? {
    level: 'pass',
    levelLabel: '未触发',
    title: '未触发重点管控要素',
    summary: '',
    items: [],
  },
});

describe('业务规则组：双方案比选', () => {
  it('禁止类方案与未触发方案比选，推荐未触发方案', () => {
    const a = scheme({
      parcelName: '方案 A',
      conclusion: {
        level: 'prohibited',
        levelLabel: '禁止 / 重大管控',
        title: '占用永久基本农田，建议调整选址',
        items: [
          { key: '永久基本农田', level: 'prohibited', area: 6 * HA, ratio: 0.6 },
          { key: '城镇开发边界', level: 'attention', area: 10 * HA, ratio: 1 },
        ],
      },
      rows: [
        { key: '耕地', area: 10 * HA, ratio: 1 },
        { key: '永久基本农田', area: 6 * HA, ratio: 0.6 },
      ],
    });
    const b = scheme({ parcelName: '方案 B' });

    const result = compareSchemes(a, b);
    expect(result.recommendation).toBe('B');
    expect(result.winnerLabel).toBe('方案 B');
    expect(result.summary).toContain('方案 B更优');
    expect(result.summary).toContain('禁止 / 重大管控');

    const level = result.metrics.find((m) => m.key === 'level');
    expect(level).toMatchObject({
      aText: '禁止 / 重大管控',
      bText: '未触发',
      better: 'B',
    });
    const farmland = result.metrics.find((m) => m.key === '永久基本农田');
    expect(farmland.better).toBe('B');
    expect(farmland.aText).toBe('6.00 公顷');
    expect(farmland.bText).toBe('0.00 公顷');
    expect(result.metrics.find((m) => m.key === 'area').better).toBeNull();
  });

  it('同等级时优先比较严格管控占压面积，再比较耕地与边界外', () => {
    const a = scheme({
      rows: [
        { key: '耕地', area: 2 * HA, ratio: 0.2 },
        { key: '永久基本农田', area: 4 * HA, ratio: 0.4 },
      ],
      conclusion: { level: 'attention', levelLabel: '需补充手续', title: '需补充手续或说明', items: [] },
    });
    const b = scheme({
      rows: [
        { key: '耕地', area: 6 * HA, ratio: 0.6 },
        { key: '永久基本农田', area: 1 * HA, ratio: 0.1 },
      ],
      conclusion: { level: 'attention', levelLabel: '需补充手续', title: '需补充手续或说明', items: [] },
    });

    const result = compareSchemes(a, b);
    expect(result.recommendation).toBe('B');
    expect(result.summary).toContain('占永久基本农田更少');
    expect(result.summary).toContain('1.00 公顷 vs 4.00 公顷');
  });

  it('等级与敏感占压都相同时比较城镇开发边界外面积', () => {
    const a = scheme({
      conclusion: {
        level: 'attention',
        levelLabel: '需补充手续',
        title: '需补充手续或说明',
        items: [{ key: '城镇开发边界', level: 'attention', area: 3 * HA, ratio: 0.3 }],
      },
    });
    const b = scheme({
      conclusion: {
        level: 'attention',
        levelLabel: '需补充手续',
        title: '需补充手续或说明',
        items: [],
      },
    });
    const result = compareSchemes(a, b);
    expect(result.recommendation).toBe('B');
    expect(result.metrics.find((m) => m.key === '城镇开发边界外').better).toBe('B');
  });

  it('两方案指标持平返回 tie', () => {
    const a = scheme({ parcelName: 'A' });
    const b = scheme({ parcelName: 'B' });
    const result = compareSchemes(a, b);
    expect(result.recommendation).toBe('tie');
    expect(result.winnerLabel).toBe('持平');
    expect(result.summary).toContain('持平');
    expect(result.metrics.every((item) => item.better === null)).toBe(true);
  });

  it('缺少结论字段时按未触发处理，不抛错', () => {
    const result = compareSchemes({}, {});
    expect(result.recommendation).toBe('tie');
    expect(result.metrics.find((m) => m.key === 'level').aText).toBe('未触发');
  });

  it('切换权重模板会改变同等级方案的得分与推荐', () => {
    const schemeX = scheme({
      rows: [{ key: '耕地', area: 10 * HA, ratio: 1 }],
      conclusion: { level: 'attention', levelLabel: '需补充手续', title: '需补充手续或说明', items: [] },
    });
    const schemeY = scheme({
      rows: [],
      conclusion: {
        level: 'attention',
        levelLabel: '需补充手续',
        title: '需补充手续或说明',
        items: [{ key: '城镇开发边界', level: 'attention', area: 10 * HA, ratio: 1 }],
      },
    });

    const balanced = compareSchemes(schemeX, schemeY, { templateId: 'balanced' });
    expect(balanced.recommendation).toBe('B');
    expect(balanced.scores.B.score).toBeGreaterThan(balanced.scores.A.score);
    expect(balanced.metrics.find((m) => m.key === 'score').better).toBe('B');

    const development = compareSchemes(schemeX, schemeY, { templateId: 'development' });
    expect(development.recommendation).toBe('A');
    expect(development.templateName).toBe('发展优先');
    expect(development.metrics.find((m) => m.key === 'score').better).toBe('A');
    expect(development.summary).toContain('发展优先');
  });
});
