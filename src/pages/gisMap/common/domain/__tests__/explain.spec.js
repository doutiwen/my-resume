import { describe, it, expect } from 'vitest';
import { evaluateCompliance } from '../compliance.js';
import { buildDecisionBrief, buildEvidenceChain } from '../explain.js';

const HA = 10000;

const OVERLAY_FEATURES = [
  {
    id: 'parcel::landuse',
    geometry: { type: 'Polygon', coordinates: [] },
    properties: {
      subject: { name: '示范项目 A 拟用地范围' },
      overlay: { category: '耕地', layerName: '现状地类', name: '华北平原耕地' },
    },
  },
  {
    id: 'parcel::farmland',
    geometry: { type: 'Polygon', coordinates: [] },
    properties: {
      subject: { name: '示范项目 A 拟用地范围' },
      overlay: { category: '永久基本农田', layerName: '永久基本农田', name: '华北平原永久基本农田集中区' },
    },
  },
];

function createPreflight() {
  const rows = [
    { key: '耕地', count: 1, area: 100 * HA, ratio: 1, areaText: '100 公顷', ratioText: '100.0%' },
    {
      key: '永久基本农田',
      count: 1,
      area: 68 * HA,
      ratio: 0.68,
      areaText: '68.00 公顷',
      ratioText: '68.0%',
    },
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
    overlayFeatures: OVERLAY_FEATURES,
    checkedCategories: ['耕地', '永久基本农田', '城镇开发边界'],
  };
}

describe('智能决策组：决策依据链与决策简报', () => {
  it('依据链包含规则编号、触发条件、实际指标与来源图斑', () => {
    const chain = buildEvidenceChain(createPreflight());
    expect(chain.items).toHaveLength(3);

    const farmland = chain.items.find((item) => item.key === '永久基本农田');
    expect(farmland).toMatchObject({
      code: 'R-FARMLAND-01',
      condition: '占压面积 > 0',
      level: 'prohibited',
      levelLabel: '禁止 / 重大管控',
    });
    expect(farmland.actual).toMatchObject({ areaText: '68.00 公顷', ratioText: '68.0%' });
    expect(farmland.sourceText).toContain('永久基本农田');
    expect(farmland.sourceText).toContain('占压图斑 1 个');
    expect(farmland.sources).toEqual([{ layerName: '永久基本农田', name: '', count: 1 }]);

    const cultivated = chain.items.find((item) => item.key === '耕地');
    expect(cultivated.code).toBe('R-CULTIVATED-01');
    expect(cultivated.sourceText).toContain('现状地类');
    expect(cultivated.sourceText).toContain('占压图斑 1 个');

    const boundary = chain.items.find((item) => item.key === '城镇开发边界');
    expect(boundary.code).toBe('R-BOUNDARY-01');
    expect(boundary.condition).toContain('已勾选城镇开发边界');
    expect(boundary.sourceText).toContain('拟用地范围与城镇开发边界比对');
    expect(boundary.actual.ratioText).toBe('100.0%');
  });

  it('未触发规则时依据链为空', () => {
    const conclusion = evaluateCompliance([], { parcelArea: 100 * HA, checked: ['耕地'] });
    const chain = buildEvidenceChain({ conclusion, area: 100 * HA, overlayFeatures: [] });
    expect(chain.items).toEqual([]);
  });

  it('决策简报表含对象、结论、占压情况、依据、比选建议与声明', () => {
    const brief = buildDecisionBrief(createPreflight(), {
      comparison: { summary: '方案 B更优：合规等级为「未触发」，方案 A为「禁止 / 重大管控」。' },
    });

    expect(brief.title).toBe('用地选址合规预检 · 决策简报');
    expect(brief.text).toContain('预检对象：示范项目 A 拟用地范围');
    expect(brief.text).toContain('拟用地面积：100 公顷');
    expect(brief.text).toContain('预检结论：禁止 / 重大管控 — 占用永久基本农田，建议调整选址');
    expect(brief.text).toContain('- 耕地：100 公顷（占拟用地 100.0%）');
    expect(brief.text).toContain('- 永久基本农田：68.00 公顷（占拟用地 68.0%）');
    expect(brief.text).toContain('[R-FARMLAND-01] 占用永久基本农田 68.00 公顷（占拟用地 68.0%）');
    expect(brief.text).toContain('[R-BOUNDARY-01]');
    expect(brief.text).toContain('比选建议：方案 B更优');
    expect(brief.text).toContain('说明：演示数据与示例规则，不作为用地审批法定依据');
    expect(brief.lines[0]).toBe('用地选址合规预检 · 决策简报');
  });

  it('传入多因子评分时简报表带出综合得分与模板', () => {
    const brief = buildDecisionBrief(createPreflight(), {
      score: { score: 34.6, templateName: '耕地保护优先', gradeLabel: '差' },
    });
    expect(brief.text).toContain('综合得分：34.6 分（耕地保护优先，评级：差）');
  });

  it('未触发规则时简报明确说明未占压，缺省字段也能安全生成', () => {
    const pass = buildDecisionBrief({
      parcelName: '示范项目 B 拟用地范围',
      area: 50 * HA,
      conclusion: evaluateCompliance([], { parcelArea: 50 * HA, checked: ['耕地'] }),
      rows: [],
      overlayFeatures: [],
    });
    expect(pass.text).toContain('占压情况：未占压任何核查图层');
    expect(pass.text).toContain('主要依据：未触发重点管控规则');
    expect(pass.text).not.toContain('比选建议');

    const empty = buildDecisionBrief({});
    expect(empty.text).toContain('预检对象：未命名范围');
    expect(empty.text).toContain('预检结论：尚未生成');
    expect(empty.text).toContain('说明：演示数据与示例规则');
  });
});
