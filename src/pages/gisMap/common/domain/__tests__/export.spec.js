import { describe, it, expect } from 'vitest';
import { buildPreflightCsv, buildPreflightGeoJson } from '../export.js';

const HA = 10000;

const CONCLUSION = {
  level: 'prohibited',
  levelLabel: '禁止 / 重大管控',
  title: '占用永久基本农田，建议调整选址',
  summary: '本次预检拟用地 12.60 公顷，占用永久基本农田 1.10 公顷（8.7%），建议调整选址方案。',
  disclaimer: '演示数据与示例规则，不作为用地审批法定依据',
  items: [
    {
      key: '永久基本农田',
      shortLabel: '占用永久基本农田',
      level: 'prohibited',
      area: 1.1 * HA,
      ratio: 1.1 / 12.6,
      areaText: '1.10 公顷',
      message: '占用永久基本农田 1.10 公顷（占拟用地 8.7%），按示例规则需严格论证并依法报批',
    },
    {
      key: '城镇开发边界',
      shortLabel: '位于城镇开发边界外',
      level: 'attention',
      area: 12.6 * HA,
      ratio: 1,
      areaText: '12.60 公顷',
      message: '拟用地有 12.60 公顷 位于城镇开发边界外（占拟用地 100.0%），示例规则下需说明规划符合性',
    },
  ],
};

describe('业务规则组：预检结果导出', () => {
  it('CSV 包含元信息、占压明细与未落到图斑的补充提示', () => {
    const csv = buildPreflightCsv({
      parcelName: '示范项目 A 拟用地范围',
      area: 12.6 * HA,
      areaLabel: '拟用地',
      rows: [
        { key: '永久基本农田', area: 1.1 * HA, ratio: 1.1 / 12.6 },
        { key: '耕地', area: 4.2 * HA, ratio: 4.2 / 12.6 },
      ],
      conclusion: CONCLUSION,
    });

    const lines = csv.split('\r\n');
    expect(lines[0]).toBe('预检对象,示范项目 A 拟用地范围');
    expect(lines[1]).toBe('拟用地面积,12.60 公顷');
    expect(lines[2]).toContain('禁止 / 重大管控：占用永久基本农田，建议调整选址');
    expect(csv).toContain('类型,占压面积(公顷),占拟用地比例(%),提示等级,提示说明');
    expect(csv).toContain(
      '永久基本农田,1.10,8.7,禁止 / 重大管控,占用永久基本农田 1.10 公顷（占拟用地 8.7%）'
    );
    // 耕地没有触发提示规则，等级与说明留空
    expect(csv).toContain('耕地,4.20,33.3,,');
    // 城镇开发边界未在占压图斑中出现，但属于补充提示
    expect(csv).toContain(
      '位于城镇开发边界外,12.60,100.0,需补充手续,拟用地有 12.60 公顷 位于城镇开发边界外'
    );
    expect(csv).toContain('说明,演示数据与示例规则，不作为用地审批法定依据');
  });

  it('CSV 正确转义逗号、引号与换行', () => {
    const csv = buildPreflightCsv({
      parcelName: '项目"A",一期',
      area: 1 * HA,
      rows: [{ key: '林地', area: 1 * HA, ratio: 1 }],
      conclusion: {
        level: 'attention',
        levelLabel: '需补充手续',
        title: '需补充手续或说明',
        summary: '第一行\n第二行',
        items: [],
      },
    });
    expect(csv).toContain('"项目""A"",一期"');
    expect(csv).toContain('"第一行\n第二行"');
  });

  it('GeoJSON 输出占压图斑并剥离业务属性到 properties', () => {
    const geo = buildPreflightGeoJson({
      parcelName: '示范项目 A 拟用地范围',
      area: 12.6 * HA,
      overlayFeatures: [
        {
          id: 'p::f1',
          geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]] },
          properties: {
            subject: { name: '示范项目 A 拟用地范围' },
            overlay: { category: '耕地', name: '华北平原耕地', layerName: '现状地类' },
          },
        },
        {
          id: 'p::f2',
          geometry: { type: 'Polygon', coordinates: [[[0, 0], [0.5, 0], [0.5, 0.5], [0, 0.5], [0, 0]]] },
          properties: {
            subject: { name: '示范项目 A 拟用地范围' },
            overlay: { category: '永久基本农田', name: '华北平原永久基本农田集中区', layerName: '永久基本农田' },
          },
        },
      ],
      conclusion: CONCLUSION,
    });

    expect(geo.type).toBe('FeatureCollection');
    expect(geo.features).toHaveLength(2);
    expect(geo.features[0].properties).toEqual({
      category: '耕地',
      name: '华北平原耕地',
      layerName: '现状地类',
      parcelName: '示范项目 A 拟用地范围',
    });
    expect(geo.metadata).toMatchObject({
      parcelName: '示范项目 A 拟用地范围',
      area: 12.6 * HA,
      areaText: '12.60 公顷',
      conclusion: {
        level: 'prohibited',
        levelLabel: '禁止 / 重大管控',
        title: '占用永久基本农田，建议调整选址',
      },
      disclaimer: '演示数据与示例规则，不作为用地审批法定依据',
    });
    expect(() => JSON.stringify(geo)).not.toThrow();
  });

  it('空结果也能安全导出', () => {
    expect(buildPreflightCsv({})).toContain('预检对象,未命名范围');
    const geo = buildPreflightGeoJson({});
    expect(geo.features).toEqual([]);
    expect(geo.metadata.conclusion).toBeNull();
  });
});
