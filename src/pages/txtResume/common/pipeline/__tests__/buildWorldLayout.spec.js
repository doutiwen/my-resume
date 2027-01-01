import { describe, it, expect } from 'vitest';
import resumeConfig from '../../../resume.config.js';
import { normalizeResume } from '../normalizeResume.js';
import { buildWorldLayout, WORLD_VIEWPORT } from '../buildWorldLayout.js';

const buildSynthetic = (count) => ({
  updatedAt: '2026.12',
  version: '1.0',
  basic: { name: '测试', title: '工程师', tagline: '', avatar: '' },
  work: Array.from({ length: count }, (_, index) => ({
    start: `${2010 + index}.01`,
    end: `${2010 + index}.06`,
    title: `经历 ${index}`,
    company: '某公司',
  })),
});

const configTimelineCount =
  resumeConfig.work.length + resumeConfig.projects.length + resumeConfig.education.length;

describe('简历世界布局清单', () => {
  it('输出最小 1080P 视口与通用功能区', () => {
    const world = buildWorldLayout(normalizeResume(resumeConfig));

    expect(world.viewport).toEqual(WORLD_VIEWPORT);
    expect(world.viewport.minWidth).toBe(1920);
    expect(world.viewport.minHeight).toBe(1080);
    expect(world.zones.map((zone) => zone.id)).toEqual([
      'entry',
      'capability',
      'skills',
      'terminal',
    ]);
    expect(world.stops[0].kind).toBe('entry');
    expect(world.stops.at(-1).kind).toBe('terminal');
    expect(world.timeline.stations).toHaveLength(configTimelineCount);

    const entry = world.zones.find((zone) => zone.id === 'entry');
    const terminal = world.zones.find((zone) => zone.id === 'terminal');
    expect(entry.u).toBeGreaterThanOrEqual(0);
    expect(terminal.u).toBeLessThanOrEqual(1);
    expect(entry.u).toBeLessThan(world.timeline.stations[0].u);
    expect(terminal.u).toBeGreaterThan(world.timeline.stations.at(-1).u);
  });

  it('站点位置由时间与数量推导，落在可用区间且按时间递增', () => {
    const world = buildWorldLayout(normalizeResume(resumeConfig));
    const stations = world.timeline.stations;
    const minGap = Math.min(0.08, 0.58 / (stations.length - 1));

    stations.forEach((station, index) => {
      expect(station.u).toBeGreaterThanOrEqual(0.12);
      expect(station.u).toBeLessThanOrEqual(0.70);
      if (index > 0) {
        expect(station.u - stations[index - 1].u).toBeGreaterThanOrEqual(minGap - 1e-9);
      }
    });
  });

  it('站点数量可任意变化，不依赖示例数据', () => {
    [0, 1, 3, 20].forEach((count) => {
      const world = buildWorldLayout(normalizeResume(buildSynthetic(count)));
      const stations = world.timeline.stations;

      expect(stations).toHaveLength(count);
      expect(world.stops).toHaveLength(count + 4);
      if (count > 1) {
        for (let i = 1; i < stations.length; i += 1) {
          expect(stations[i].u).toBeGreaterThan(stations[i - 1].u);
        }
        expect(stations.at(-1).u).toBeLessThanOrEqual(0.70 + 1e-9);
      }
    });
  });

  it('默认聚焦取最近一条经历，也支持配置指定合法条目', () => {
    const normalized = normalizeResume(resumeConfig);
    const world = buildWorldLayout(normalized);
    const latest = normalized.timeline.at(-1);
    expect(world.initialFocus).toBe(latest.id);

    const normalizedWithDefault = normalizeResume({
      ...resumeConfig,
      defaultFocus: normalized.timeline[0].id,
    });
    expect(buildWorldLayout(normalizedWithDefault).initialFocus).toBe(
      normalized.timeline[0].id,
    );

    const normalizedWithInvalid = normalizeResume({
      ...resumeConfig,
      defaultFocus: 'not-exist',
    });
    expect(buildWorldLayout(normalizedWithInvalid).initialFocus).toBe(latest.id);
  });

  it('站点附带展示所需的派生信息', () => {
    const world = buildWorldLayout(normalizeResume(resumeConfig));
    const station = world.timeline.stations.find((item) => item.title === '高级前端工程师');

    expect(station).toBeTruthy();
    expect(station.period).toBe('2021.07 — 至今');
    expect(station.duration).toBe('5 年 5 个月');
    expect(station.startYear).toBe(2021);
  });
});
