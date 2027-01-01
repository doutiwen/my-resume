import { describe, it, expect } from 'vitest';
import resumeConfig from '../../../resume.config.js';
import { normalizeResume, periodNumber, formatDuration } from '../normalizeResume.js';

const baseConfig = {
  updatedAt: '2026.12',
  version: '1.0',
  basic: { name: '李四', title: '工程师', tagline: '定位', avatar: 'avatar.png' },
  capabilities: [{ id: 'arch', name: '架构设计', desc: '分层' }],
  work: [
    {
      start: '2020.01',
      end: '2021.01',
      title: '前端工程师',
      company: '某公司',
      points: [{ text: '完成某系统', capabilities: ['arch'] }],
    },
  ],
};

describe('简历配置转换（配置 → 渲染模型）', () => {
  it('默认配置能转换为渲染模型且不包含任何联系方式', () => {
    const normalized = normalizeResume(resumeConfig);
    const serialized = JSON.stringify(normalized);

    expect(normalized.basic.name).toBeTruthy();
    expect(normalized.basic).not.toHaveProperty('email');
    expect(normalized.basic).not.toHaveProperty('phone');
    expect(normalized.basic).not.toHaveProperty('location');
    expect(normalized.basic).not.toHaveProperty('links');
    expect(serialized).not.toContain('zhangsan@email.com');
    expect(serialized).not.toContain('138-0000-0000');
  });

  it('配置里误填了联系方式也会被白名单丢弃', () => {
    const normalized = normalizeResume({
      ...baseConfig,
      basic: {
        ...baseConfig.basic,
        email: 'private@example.com',
        phone: '123',
        location: '某地',
        links: [{ label: 'GitHub', url: 'https://github.com' }],
      },
    });
    const serialized = JSON.stringify(normalized);

    expect(serialized).not.toContain('private@example.com');
    expect(serialized).not.toContain('某地');
    expect(serialized).not.toContain('github.com');
  });

  it('work / projects / education 分开配置，转换后按时间排序并自动生成 id', () => {
    const normalized = normalizeResume({
      ...baseConfig,
      work: [
        {
          start: '2022.01',
          end: '2022.06',
          title: '较晚的工作',
          company: 'B 公司',
          points: [{ text: '工作成果', capabilities: ['arch'] }],
        },
        {
          start: '2020.01',
          end: '2021.01',
          title: '较早的工作',
          company: 'A 公司',
          points: ['普通成果'],
        },
      ],
      projects: [
        {
          start: '2023.01',
          end: '2023.06',
          title: '项目 A',
          results: [{ text: '项目成果', capabilities: ['arch'] }, '另一条结果'],
        },
      ],
      education: [
        {
          start: '2016.09',
          end: '2020.06',
          school: '某大学',
          major: '计算机科学',
          note: '奖学金',
        },
      ],
    });

    expect(normalized.timeline.map((item) => item.type)).toEqual([
      'edu',
      'work',
      'work',
      'project',
    ]);
    expect(normalized.timeline.map((item) => item.id)).toEqual([
      'edu-1',
      'work-1',
      'work-2',
      'project-1',
    ]);
    expect(normalized.timeline[0].org).toBe('某大学');
    expect(normalized.timeline[0].title).toBe('计算机科学');
    expect(normalized.timeline[0].bullets).toEqual([
      { text: '奖学金', capabilities: [] },
    ]);
    expect(normalized.derived.workTimeline).toHaveLength(2);
    expect(normalized.derived.projectTimeline).toHaveLength(1);
    expect(normalized.derived.eduTimeline).toHaveLength(1);
    expect(normalized.derived.projectTimeline[0].results).toEqual(['项目成果', '另一条结果']);
    expect(normalized.derived.capabilityEvidence.arch.map((item) => item.text)).toEqual([
      '工作成果',
      '项目成果',
    ]);
  });

  it('默认配置的工作、项目、教育数量与能力证据能正确汇总', () => {
    const normalized = normalizeResume(resumeConfig);

    expect(normalized.summary).toHaveLength(3);
    expect(normalized.derived.workTimeline).toHaveLength(3);
    expect(normalized.derived.projectTimeline).toHaveLength(3);
    expect(normalized.derived.eduTimeline).toHaveLength(2);
    expect(normalized.timeline).toHaveLength(8);
    expect(normalized.timeline.at(-1).id).toBe('project-3');
    expect(normalized.derived.capabilityEvidence.arch.length).toBeGreaterThan(0);
  });

  it('进行中的条目省略 end 或写“至今”都按 updatedAt 计算时长与跨度', () => {
    const normalized = normalizeResume({
      ...baseConfig,
      work: [
        {
          start: '2025.01',
          end: '至今',
          title: '当前工作',
          company: '某公司',
        },
      ],
    });

    expect(periodNumber('2025.01')).toBeCloseTo(2025, 5);
    expect(formatDuration('2025.01', '2026.12')).toBe('1 年 11 个月');
    expect(normalized.timeline[0].end).toBeNull();
    expect(normalized.derived.timelineSpan.to).toBeCloseTo(periodNumber('2026.12'), 5);
    expect(normalized.derived.workTimeline[0].end).toBeNull();
  });

  it('可选字段缺失时补齐默认值，字符串写法也能转换', () => {
    const normalized = normalizeResume({
      updatedAt: '2026.12',
      basic: { name: '王五', title: '开发者' },
      capabilities: [],
      work: [{ start: '2020.01', title: '工程师', company: '某公司' }],
      projects: [
        {
          start: '2022.01',
          end: '2022.12',
          title: '项目',
          results: ['结果一'],
          links: ['https://example.com'],
        },
      ],
      education: [{ start: '2016.09', end: '2020.06', school: '某大学', major: '软件工程' }],
      skills: [{ group: '语言', items: ['JavaScript'] }],
    });

    const work = normalized.derived.workTimeline[0];
    expect(work.bullets).toEqual([]);
    expect(work.stack).toEqual([]);
    expect(work.links).toEqual([]);
    expect(work.end).toBeNull();

    const project = normalized.derived.projectTimeline[0];
    expect(project.problem).toBe('');
    expect(project.decisions).toEqual([]);
    expect(project.results).toEqual(['结果一']);
    expect(project.links).toEqual([{ label: 'https://example.com', url: 'https://example.com' }]);

    const edu = normalized.derived.eduTimeline[0];
    expect(edu.bullets).toEqual([]);
    expect(normalized.skills[0].items[0]).toEqual({
      name: 'JavaScript',
      level: '',
      years: null,
    });
    expect(normalized.summary).toEqual([]);
  });

  it('必填字段缺失或格式错误时抛出带路径的可读错误', () => {
    expect(() =>
      normalizeResume({ ...baseConfig, basic: { ...baseConfig.basic, name: '' } }),
    ).toThrow(/basic\.name/);
    expect(() =>
      normalizeResume({
        ...baseConfig,
        work: [{ ...baseConfig.work[0], start: '2020-01' }],
      }),
    ).toThrow(/work\[0\]\.start/);
    expect(() =>
      normalizeResume({
        ...baseConfig,
        work: [{ ...baseConfig.work[0], end: '2019.01' }],
      }),
    ).toThrow(/结束时间不能早于开始时间/);
    expect(() =>
      normalizeResume({
        ...baseConfig,
        projects: [{ start: '2022.01', end: '2022.12' }],
      }),
    ).toThrow(/projects\[0\]\.title/);
    expect(() =>
      normalizeResume({
        ...baseConfig,
        capabilities: [baseConfig.capabilities[0], baseConfig.capabilities[0]],
      }),
    ).toThrow(/能力 id 重复/);
    expect(() =>
      normalizeResume({
        ...baseConfig,
        metrics: [{ value: 'abc', label: '指标' }],
      }),
    ).toThrow(/metrics\[0\]\.value/);
  });
});
