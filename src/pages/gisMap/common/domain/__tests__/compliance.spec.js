import { describe, it, expect } from 'vitest';
import { evaluateCompliance } from '../compliance.js';
import { DISCLAIMER } from '../landUse.js';
import { formatAreaHa, formatPercent } from '../format.js';

/** 1 公顷 = 10000 平方米，测试里用公顷写数据更直观 */
const HA = 10000;

describe('自然资源领域：业务格式化', () => {
  it('面积按公顷 / 万公顷输出，非法值返回占位', () => {
    expect(formatAreaHa(12.6 * HA)).toBe('12.60 公顷');
    expect(formatAreaHa(1234.5 * HA)).toBe('1,235 公顷');
    expect(formatAreaHa(56000 * HA)).toBe('5.60 万公顷');
    expect(formatAreaHa(0)).toBe('0.00 公顷');
    expect(formatAreaHa(NaN)).toBe('—');
    expect(formatAreaHa(-1)).toBe('—');
  });

  it('占比按百分比输出', () => {
    expect(formatPercent(0.0873)).toBe('8.7%');
    expect(formatPercent(1)).toBe('100.0%');
    expect(formatPercent(NaN)).toBe('—');
  });
});

describe('自然资源领域：合规规则引擎', () => {
  it('未占压任何管控要素时给出 pass 结论', () => {
    // 未勾选城镇开发边界：不做边界外判定，避免把“未核查”误报成问题
    const res = evaluateCompliance([], {
      parcelArea: 12.6 * HA,
      checked: ['耕地', '永久基本农田', '生态保护红线'],
    });
    expect(res.level).toBe('pass');
    expect(res.title).toBe('未触发重点管控要素');
    expect(res.summary).toContain('拟用地 12.60 公顷');
    expect(res.summary).toContain('可进入下一步核查');
    expect(res.items).toEqual([]);
    expect(res.disclaimer).toBe(DISCLAIMER);
  });

  it('占用永久基本农田为最高等级，并按等级与面积排序', () => {
    const rows = [
      { key: '耕地', area: 4.2 * HA },
      { key: '永久基本农田', area: 1.1 * HA },
    ];
    const res = evaluateCompliance(rows, { parcelArea: 12.6 * HA });

    expect(res.level).toBe('prohibited');
    expect(res.items.map((item) => item.key)).toEqual(['永久基本农田', '耕地']);
    expect(res.items[0].ratio).toBeCloseTo(1.1 / 12.6);
    expect(res.items[0].areaText).toBe('1.10 公顷');
    expect(res.items[0].ratioText).toBe('8.7%');
    expect(res.title).toBe('占用永久基本农田，建议调整选址');
    expect(res.summary).toContain('占用永久基本农田 1.10 公顷（8.7%）');
    expect(res.summary).toContain('占用耕地 4.20 公顷（33.3%）');
    expect(res.summary).toContain('建议调整选址方案');
  });

  it('涉及生态保护红线直接触发禁止类', () => {
    const res = evaluateCompliance([{ key: '生态保护红线', area: 2 * HA }], {
      parcelArea: 10 * HA,
    });
    expect(res.level).toBe('prohibited');
    expect(res.title).toBe('涉及生态保护红线，建议调整选址');
    expect(res.items[0].message).toContain('原则上限制开发建设活动');
  });

  it('勾选城镇开发边界且部分位于边界外时提示规划符合性', () => {
    const res = evaluateCompliance([{ key: '城镇开发边界', area: 6 * HA }], {
      parcelArea: 12 * HA,
      checked: ['城镇开发边界'],
    });
    const item = res.items.find((entry) => entry.key === '城镇开发边界');
    expect(item).toBeTruthy();
    expect(item.area).toBe(6 * HA);
    expect(item.ratio).toBeCloseTo(0.5);
    expect(item.message).toContain('位于城镇开发边界外');
    expect(res.level).toBe('attention');
    expect(res.title).toBe('需补充手续或说明');
  });

  it('未勾选城镇开发边界时不做边界外判定', () => {
    const res = evaluateCompliance([], {
      parcelArea: 12 * HA,
      checked: ['耕地'],
    });
    expect(res.items.find((entry) => entry.key === '城镇开发边界')).toBeUndefined();
    expect(res.level).toBe('pass');
  });

  it('完全位于城镇开发边界内时不提示边界外', () => {
    const res = evaluateCompliance([{ key: '城镇开发边界', area: 12 * HA }], {
      parcelArea: 12 * HA,
      checked: ['城镇开发边界'],
    });
    expect(res.items.find((entry) => entry.key === '城镇开发边界')).toBeUndefined();
    expect(res.level).toBe('pass');
  });

  it('同一类型多行碎片合并面积，忽略无效行与极小碎片', () => {
    const rows = [
      { key: '耕地', area: 1 * HA },
      { key: '耕地', area: 2 * HA },
      { key: '林地', area: 1e-4 },
      { key: '草地', area: NaN },
      { key: '', area: 5 * HA },
    ];
    const res = evaluateCompliance(rows, { parcelArea: 10 * HA });
    expect(res.items).toHaveLength(1);
    expect(res.items[0].key).toBe('耕地');
    expect(res.items[0].area).toBe(3 * HA);
    expect(res.items[0].ratioText).toBe('30.0%');
  });

  it('缺少拟用地面积时不抛错，占比退化为 0', () => {
    const res = evaluateCompliance([{ key: '林地', area: 1 * HA }], {});
    expect(res.level).toBe('attention');
    expect(res.items[0].ratio).toBe(0);
    expect(res.items[0].ratioText).toBe('0.0%');
  });

  it('开启外扩安全距离时支持自定义面积口径称呼', () => {
    const res = evaluateCompliance([{ key: '耕地', area: 1 * HA }], {
      parcelArea: 5 * HA,
      checked: [],
      areaLabel: '核查范围',
    });
    expect(res.summary).toContain('本次预检核查范围 5.00 公顷');
    expect(res.summary).toContain('占用耕地 1.00 公顷（20.0%）');
    expect(res.items[0].message).toContain('占核查范围 20.0%');
  });
});
