import { formatDuration, formatPeriod, periodNumber } from '../data/resume';

/**
 * 履历 → 3D 布局（纯函数，可单测）
 *
 * 约定：Z 轴 = 时间，远端（Z 小）是过去，近端（Z 大）是现在；
 * 工作经历向上生长，项目向下生长，教育贴着轴线。
 */

export const SPAN_Z = 32; // 时间轴主体长度（世界单位）
export const SPAN_PAD = 2.2; // 两端留白，避免首尾节点贴边

// 各类型的生长方向与柱体高度
export const NODE_STYLE = {
  work: { dir: 1, height: 1.15 },
  project: { dir: -1, height: 1 },
  edu: { dir: 1, height: 0.5 },
};

export function buildTimelineLayout(timeline, span) {
  const total = Math.max(1, span.to - span.from);
  // 时间 → Z：线性映射，保证刻度间距可直接比较
  const mapTime = (value) => SPAN_PAD + ((value - span.from) / total) * SPAN_Z;

  const nodes = timeline.map((item, index) => {
    const startZ = mapTime(periodNumber(item.start));
    // 进行中的条目以数据更新时间作为终点
    const endZ = mapTime(item.end ? periodNumber(item.end) : span.to);
    const style = NODE_STYLE[item.type] ?? NODE_STYLE.work;
    return {
      id: item.id,
      type: item.type,
      title: item.title,
      // 站牌标签的文字（HTML 层渲染），与右侧列表同一份数据
      period: formatPeriod(item),
      // 站牌编号（按时间正序）与在岗时长，用来把标签做成一枚真正的站台牌
      order: String(index + 1).padStart(2, '0'),
      duration: formatDuration(item.start, item.end ?? span.to),
      // 起始年份：年份刻度尺上要把它高亮
      startYear: Math.floor(periodNumber(item.start)),
      // 标签左右交替挂在门架两端，避免沿视线叠成一团
      side: index % 2 === 0 ? 1 : -1,
      startZ,
      // 极短的条目也保留一段可见的长度，否则柱体退化成一条线
      endZ: Math.max(endZ, startZ + 0.4),
      dir: style.dir,
      height: style.height,
    };
  });

  // 年份刻度：按整年生成，作为时间的可读参照（不生成未来的年份）
  const years = [];
  for (let year = Math.floor(span.from); year <= Math.floor(span.to); year += 1) {
    years.push({ year, z: mapTime(year) });
  }

  // 时间轴末端（「至今」）的月份文字，给 NOW 标记用
  const endMonths = Math.round(span.to * 12);
  const endLabel = `${Math.floor(endMonths / 12)}.${String((endMonths % 12) + 1).padStart(2, '0')}`;

  return {
    nodes,
    years,
    // 轴的起止位置：终点用来立 NOW 标记
    startZ: SPAN_PAD,
    endZ: SPAN_PAD + SPAN_Z,
    endLabel,
    length: SPAN_Z + SPAN_PAD * 2,
  };
}
