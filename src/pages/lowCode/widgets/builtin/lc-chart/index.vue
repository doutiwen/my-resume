<template>
  <div class="lc-chart" :style="css">
    <div v-if="!hasData" class="lc-chart__empty">暂无数据</div>

    <template v-else>
      <svg
        class="lc-chart__svg"
        :viewBox="`0 0 ${W} ${H}`"
        preserveAspectRatio="xMidYMid meet"
        role="img"
      >
        <!-- 饼图 -->
        <template v-if="type === 'pie'">
          <template v-for="(slice, index) in slices" :key="index">
            <circle
              v-if="slice.full"
              :cx="pieCenter.cx"
              :cy="pieCenter.cy"
              :r="pieCenter.r + (hoverIndex === index ? 3 : 0)"
              :fill="colorOf(index)"
              class="lc-chart__shape"
              @mouseenter="hoverIndex = index"
              @mouseleave="hoverIndex = -1"
              @click="emitPoint(series[index])"
            />
            <path
              v-else
              :d="slicePath(slice, index)"
              :fill="colorOf(index)"
              class="lc-chart__shape"
              @mouseenter="hoverIndex = index"
              @mouseleave="hoverIndex = -1"
              @click="emitPoint(series[index])"
            />
            <text
              v-if="showValue && slice.percent >= 0.06"
              :x="slice.labelX"
              :y="slice.labelY"
              text-anchor="middle"
              dominant-baseline="middle"
              class="lc-chart__slice-text"
            >
              {{ slice.percentText }}
            </text>
          </template>
        </template>

        <!-- 折线 / 柱状 -->
        <template v-else>
          <g class="lc-chart__grid">
            <line
              v-for="line in gridLines"
              :key="`g-${line.value}`"
              :x1="plot.x"
              :y1="line.y"
              :x2="plot.x + plot.w"
              :y2="line.y"
            />
            <text
              v-for="line in gridLines"
              :key="`t-${line.value}`"
              :x="plot.x - 6"
              :y="line.y"
              text-anchor="end"
              dominant-baseline="middle"
            >
              {{ line.label }}
            </text>
          </g>
          <line :x1="plot.x" :y1="plot.y" :x2="plot.x" :y2="plot.y + plot.h" class="lc-chart__axis" />
          <line
            :x1="plot.x"
            :y1="plot.y + plot.h"
            :x2="plot.x + plot.w"
            :y2="plot.y + plot.h"
            class="lc-chart__axis"
          />
          <text
            v-for="tick in xTicks"
            :key="`x-${tick.index}`"
            :x="tick.x"
            :y="H - 6"
            text-anchor="middle"
            class="lc-chart__tick"
          >
            {{ tick.label }}
          </text>

          <template v-if="type === 'line'">
            <polyline :points="linePointsAttr" :stroke="colors[0]" class="lc-chart__line" />
            <g
              v-for="(point, index) in linePoints"
              :key="`p-${index}`"
              class="lc-chart__shape-group"
              @mouseenter="hoverIndex = index"
              @mouseleave="hoverIndex = -1"
              @click="emitPoint(series[index])"
            >
              <circle :cx="point.x" :cy="point.y" r="9" fill="transparent" />
              <circle
                :cx="point.x"
                :cy="point.y"
                :r="hoverIndex === index ? 4.5 : 3"
                :fill="colors[0]"
              />
              <text
                v-if="showValue"
                :x="point.x"
                :y="point.y - 9"
                text-anchor="middle"
                class="lc-chart__value"
              >
                {{ formatValue(point.value) }}
              </text>
            </g>
          </template>

          <template v-else>
            <g
              v-for="(bar, index) in bars"
              :key="`b-${index}`"
              class="lc-chart__shape-group"
              @mouseenter="hoverIndex = index"
              @mouseleave="hoverIndex = -1"
              @click="emitPoint(series[index])"
            >
              <rect
                :x="bar.x"
                :y="bar.y"
                :width="bar.width"
                :height="bar.height"
                :fill="colorOf(index)"
                :fill-opacity="hoverIndex === index ? 1 : 0.88"
                rx="2"
              />
              <text
                v-if="showValue"
                :x="bar.x + bar.width / 2"
                :y="bar.y - 5"
                text-anchor="middle"
                class="lc-chart__value"
              >
                {{ formatValue(bar.value) }}
              </text>
            </g>
          </template>
        </template>

        <!-- 悬浮提示 -->
        <g v-if="tip" class="lc-chart__tip" pointer-events="none">
          <rect :x="tip.x" :y="tip.y" :width="tip.width" height="18" rx="3" />
          <text :x="tip.x + 7" :y="tip.y + 12">{{ tip.text }}</text>
        </g>
      </svg>

      <div v-if="showLegend && legend.length" class="lc-chart__legend">
        <span v-for="(item, index) in legend" :key="`${item.label}-${index}`" class="lc-chart__legend-item">
          <i :style="{ background: item.color }" />
          {{ item.label }}
        </span>
      </div>
    </template>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue';
import { styleToCss } from '../../../core/style';

const DEFAULT_PALETTE = [
  '#3b82f6',
  '#10b981',
  '#f59e0b',
  '#ef4444',
  '#8b5cf6',
  '#06b6d4',
  '#ec4899',
  '#84cc16',
];

// 固定画布坐标系，外层宽高由文档样式决定
const W = 320;
const H = 180;
const plot = { x: 34, y: 14, w: 320 - 34 - 14, h: 180 - 14 - 24 };

const props = defineProps({
  node: { type: Object, required: true },
  data: { type: null, default: null },
  onEvent: { type: Function, default: () => {} },
});

const hoverIndex = ref(-1);

const css = computed(() => styleToCss(props.node.style));

const type = computed(() => {
  const raw = props.node.props?.chartType;
  return ['line', 'bar', 'pie'].includes(raw) ? raw : 'bar';
});
const showLegend = computed(() => props.node.props?.showLegend !== false);
const showValue = computed(() => props.node.props?.showValue === true);

const colors = computed(() => {
  const raw = props.node.props?.palette;
  const list = Array.isArray(raw) ? raw.filter((item) => typeof item === 'string' && item) : [];
  return list.length ? list : DEFAULT_PALETTE;
});

function colorOf(index) {
  return colors.value[index % colors.value.length];
}

// 数据统一成 { label, value }，脏数据降级为 0
const series = computed(() => {
  const list = Array.isArray(props.data) ? props.data : [];
  return list.map((item, index) => {
    if (item && typeof item === 'object') {
      const value = Number(item.value);
      return {
        label: String(item.label ?? item.name ?? index + 1),
        value: Number.isFinite(value) ? value : 0,
      };
    }
    const value = Number(item);
    return { label: String(index + 1), value: Number.isFinite(value) ? value : 0 };
  });
});

const pieCenter = computed(() => ({ cx: W / 2, cy: H / 2, r: Math.min(W, H) / 2 - 20 }));

const pieTotal = computed(() =>
  series.value.reduce((sum, item) => sum + Math.max(item.value, 0), 0),
);

const hasData = computed(() => series.value.length > 0 && (type.value !== 'pie' || pieTotal.value > 0));

const bounds = computed(() => {
  const values = series.value.map((item) => item.value);
  if (!values.length) return { min: 0, max: 1 };
  let max = Math.max(...values, 0);
  let min = Math.min(...values, 0);
  if (max === min) max = min + 1;
  return { min, max: max + (max - min) * 0.1 };
});

const band = computed(() => plot.w / Math.max(series.value.length, 1));

function bandCenter(index) {
  return plot.x + band.value * (index + 0.5);
}

function yOf(value) {
  const { min, max } = bounds.value;
  return plot.y + plot.h - ((value - min) / (max - min)) * plot.h;
}

const gridLines = computed(() => {
  const { min, max } = bounds.value;
  return [0, 1, 2, 3].map((index) => {
    const value = min + ((max - min) * index) / 3;
    return { y: yOf(value), label: formatValue(value), value };
  });
});

const xTicks = computed(() => {
  const step = Math.max(1, Math.ceil(series.value.length / 8));
  return series.value
    .map((item, index) => ({ index, x: bandCenter(index), label: item.label }))
    .filter((tick) => tick.index % step === 0);
});

const linePoints = computed(() =>
  series.value.map((item, index) => ({ x: bandCenter(index), y: yOf(item.value), value: item.value })),
);

const linePointsAttr = computed(() =>
  linePoints.value.map((point) => `${point.x},${point.y}`).join(' '),
);

const bars = computed(() => {
  const width = Math.min(28, band.value * 0.58);
  const baseline = yOf(0);
  return series.value.map((item, index) => {
    const top = yOf(item.value);
    return {
      x: bandCenter(index) - width / 2,
      y: Math.min(top, baseline),
      width,
      height: Math.abs(baseline - top),
      value: item.value,
    };
  });
});

const slices = computed(() => {
  const total = pieTotal.value;
  if (total <= 0) return [];
  const { cx, cy, r } = pieCenter.value;
  let angle = -Math.PI / 2;
  return series.value.map((item) => {
    const ratio = Math.max(item.value, 0) / total;
    const start = angle;
    const end = angle + ratio * Math.PI * 2;
    angle = end;
    const mid = (start + end) / 2;
    return {
      start,
      end,
      full: ratio >= 0.9999,
      percent: ratio,
      percentText: `${Math.round(ratio * 100)}%`,
      labelX: cx + Math.cos(mid) * r * 0.62,
      labelY: cy + Math.sin(mid) * r * 0.62,
    };
  });
});

function slicePath(slice, index) {
  const { cx, cy, r } = pieCenter.value;
  const radius = r + (hoverIndex.value === index ? 3 : 0);
  const x1 = cx + radius * Math.cos(slice.start);
  const y1 = cy + radius * Math.sin(slice.start);
  const x2 = cx + radius * Math.cos(slice.end);
  const y2 = cy + radius * Math.sin(slice.end);
  const large = slice.end - slice.start > Math.PI ? 1 : 0;
  return `M ${cx} ${cy} L ${x1} ${y1} A ${radius} ${radius} 0 ${large} 1 ${x2} ${y2} Z`;
}

const legend = computed(() => {
  if (type.value === 'line') return [{ label: '数值', color: colors.value[0] }];
  return series.value.map((item, index) => ({ label: item.label, color: colorOf(index) }));
});

function formatValue(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return '-';
  return Number.isInteger(number) ? String(number) : String(Math.round(number * 100) / 100);
}

const tip = computed(() => {
  if (hoverIndex.value < 0) return null;
  const item = series.value[hoverIndex.value];
  if (!item) return null;
  const text = `${item.label}: ${formatValue(item.value)}`;
  const width = Math.max(56, text.length * 6 + 14);
  let x;
  let y;
  if (type.value === 'pie') {
    const slice = slices.value[hoverIndex.value];
    if (!slice) return null;
    const mid = (slice.start + slice.end) / 2;
    x = pieCenter.value.cx + Math.cos(mid) * pieCenter.value.r * 0.62 - width / 2;
    y = pieCenter.value.cy + Math.sin(mid) * pieCenter.value.r * 0.62 - 9;
  } else {
    x = bandCenter(hoverIndex.value) - width / 2;
    y = yOf(item.value) - 24;
  }
  x = Math.min(Math.max(x, 2), W - width - 2);
  y = Math.max(y, 2);
  return { x, y, width, text };
});

function emitPoint(item) {
  if (!item) return;
  props.onEvent('point-click', { label: item.label, value: item.value });
}
</script>

<style scoped>
.lc-chart {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 6px;
  overflow: hidden;
}
.lc-chart__svg {
  flex: 1;
  width: 100%;
  min-height: 0;
}
.lc-chart__empty {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  opacity: 0.55;
}
.lc-chart__shape {
  cursor: pointer;
  transition: opacity 0.15s ease;
}
.lc-chart__shape-group {
  cursor: pointer;
}
.lc-chart__line {
  fill: none;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.lc-chart__grid line {
  stroke: #e5e7eb;
  stroke-width: 1;
  stroke-dasharray: 3 3;
}
.lc-chart__grid text {
  fill: #9ca3af;
  font-size: 8px;
}
.lc-chart__axis {
  stroke: #e5e7eb;
  stroke-width: 1;
}
.lc-chart__tick {
  fill: #9ca3af;
  font-size: 8px;
}
.lc-chart__value {
  fill: #6b7280;
  font-size: 8px;
}
.lc-chart__slice-text {
  fill: #ffffff;
  font-size: 9px;
  pointer-events: none;
}
.lc-chart__tip rect {
  fill: rgba(17, 24, 39, 0.86);
}
.lc-chart__tip text {
  fill: #ffffff;
  font-size: 9px;
}
.lc-chart__legend {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 12px;
  font-size: 11px;
  color: inherit;
  opacity: 0.8;
}
.lc-chart__legend-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.lc-chart__legend-item i {
  width: 8px;
  height: 8px;
  border-radius: 2px;
}
</style>
