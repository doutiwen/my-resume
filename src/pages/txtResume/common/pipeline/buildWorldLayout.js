import { formatDuration, formatPeriod, periodNumber } from './normalizeResume.js';
import { STOP_KIND } from '../contracts/interactionActions.js';

/**
 * 简历世界布局（纯函数，不依赖 Three / DOM / Canvas）
 *
 * 输入是归一化后的 resume，输出构建期固定的世界清单：
 * - 时间站点沿轨道曲线的归一化位置 u 与站点元数据；
 * - 入口、能力、技能、终点等功能区和导航顺序；
 * - 默认聚焦站点。
 *
 * 站点数量、经历时间跨度都由数据推导，不写死任何条目或 ID。
 */

export const WORLD_VIEWPORT = Object.freeze({
  minWidth: 1920,
  minHeight: 1080,
  aspect: 16 / 9,
});

// 曲线两端留给入口广场与终点站，近端依次放能力换乘厅与技能机务段
const ZONE_ENTRY_U = 0.03;
const ZONE_CAPABILITY_U = 0.77;
const ZONE_SKILLS_U = 0.84;
const ZONE_TERMINAL_U = 0.92;
const STATION_START_U = 0.12;
const STATION_END_U = 0.70;
const STATION_MAX_GAP = 0.08;

const TYPE_LABELS = {
  work: '工作',
  project: '项目',
  edu: '教育',
};

function shortTypeLabel(type) {
  return TYPE_LABELS[type] ?? type ?? '';
}

function assignStationPositions(timeline, span) {
  const count = timeline.length;
  if (!count) return [];

  if (count === 1) return [(STATION_START_U + STATION_END_U) / 2];

  const total = Math.max(0.001, span.to - span.from);
  const available = STATION_END_U - STATION_START_U;
  // 站点多到固定最小间距放不下时，均分可用长度，避免末端溢出轨道
  const gap = Math.min(STATION_MAX_GAP, available / (count - 1));
  const positions = timeline.map(
    (entry) =>
      STATION_START_U + ((periodNumber(entry.start) - span.from) / total) * available,
  );

  // 先从前向后推开重叠站点
  for (let i = 1; i < count; i += 1) {
    positions[i] = Math.max(positions[i], positions[i - 1] + gap);
  }

  // 末端越界时从后向前压回，间距约束保证首站不会被压出左边界
  if (positions[count - 1] > STATION_END_U) {
    positions[count - 1] = STATION_END_U;
    for (let i = count - 2; i >= 0; i -= 1) {
      positions[i] = Math.min(positions[i], positions[i + 1] - gap);
    }
  }

  return positions;
}

export function buildWorldLayout(resume) {
  const span = resume.derived.timelineSpan;
  const positions = assignStationPositions(resume.timeline, span);

  const stations = resume.timeline.map((entry, index) => {
    const typeLabel = shortTypeLabel(entry.type);
    return {
      id: entry.id,
      entryId: entry.id,
      index,
      order: String(index + 1).padStart(2, '0'),
      type: entry.type,
      typeLabel,
      shortLabel: `${entry.start.slice(2, 7)} ${typeLabel}`.trim(),
      period: formatPeriod(entry),
      duration: formatDuration(entry.start, entry.end ?? resume.meta.updatedAt),
      title: entry.title,
      org: entry.org,
      role: entry.role,
      startYear: Math.floor(periodNumber(entry.start)),
      side: index % 2 === 0 ? 1 : -1,
      u: positions[index],
    };
  });

  const total = Math.max(0.001, span.to - span.from);
  const available = STATION_END_U - STATION_START_U;
  const years = [];
  for (let year = Math.floor(span.from); year <= Math.floor(span.to); year += 1) {
    years.push({
      year,
      u: resume.timeline.length
        ? STATION_START_U + ((year - span.from) / total) * available
        : 0.5,
    });
  }

  const stationIds = new Set(stations.map((station) => station.id));

  const zones = [
    {
      id: 'entry',
      kind: STOP_KIND.entry,
      order: 0,
      label: '入口',
      navLabel: '入口',
      u: ZONE_ENTRY_U,
    },
    {
      id: 'capability',
      kind: STOP_KIND.capability,
      order: 0,
      label: '能力换乘厅',
      navLabel: '能力',
      u: ZONE_CAPABILITY_U,
    },
    {
      id: 'skills',
      kind: STOP_KIND.skills,
      order: 0,
      label: '技能机务段',
      navLabel: '技能',
      u: ZONE_SKILLS_U,
    },
    {
      id: 'terminal',
      kind: STOP_KIND.terminal,
      order: 0,
      label: '终点 NOW',
      navLabel: '终点',
      u: ZONE_TERMINAL_U,
    },
  ];

  const stops = [
    { id: 'entry', kind: STOP_KIND.entry, label: '入口', navLabel: '入口', order: 0 },
    ...stations.map((station, index) => ({
      id: station.id,
      kind: STOP_KIND.station,
      entryId: station.entryId,
      label: station.title,
      navLabel: station.shortLabel,
      order: index + 1,
      type: station.type,
    })),
    ...['capability', 'skills', 'terminal'].map((id, index) => {
      const zone = zones.find((item) => item.id === id);
      return {
        id: zone.id,
        kind: zone.kind,
        label: zone.label,
        navLabel: zone.navLabel,
        order: stations.length + 1 + index,
      };
    }),
  ];

  // 导航顺序：入口 → 时间站点 → 能力 → 技能 → 终点
  zones.forEach((zone, index) => {
    zone.order = index === 0 ? 0 : stations.length + index;
  });

  const initialFocus = stationIds.has(resume.defaultFocus)
    ? resume.defaultFocus
    : stations[stations.length - 1]?.id ?? null;

  return {
    version: 1,
    viewport: WORLD_VIEWPORT,
    initialFocus,
    timeline: {
      span: { from: span.from, to: span.to },
      endLabel: resume.meta.updatedAt,
      stations,
      years,
    },
    zones,
    stops,
    // 文字资产在后续阶段接入，本阶段只产出纯布局清单
    assets: null,
  };
}
