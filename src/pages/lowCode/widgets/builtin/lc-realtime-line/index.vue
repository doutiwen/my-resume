<template>
  <div class="lc-realtime-line" :style="css">
    <div class="lc-realtime-line__head">
      <span class="lc-realtime-line__label">实时趋势</span>
      <span class="lc-realtime-line__current">{{ currentText }}</span>
    </div>

    <div v-if="!points" class="lc-realtime-line__empty">等待数据…</div>

    <svg
      v-else
      class="lc-realtime-line__svg"
      :viewBox="`0 0 ${W} ${H}`"
      preserveAspectRatio="none"
      role="img"
    >
      <polygon :points="areaPoints" class="lc-realtime-line__area" />
      <polyline
        :points="points"
        class="lc-realtime-line__line"
        vector-effect="non-scaling-stroke"
      />
      <circle :cx="lastPoint.x" :cy="lastPoint.y" r="2" class="lc-realtime-line__dot" />
    </svg>
  </div>
</template>

<script setup>
// 固定窗口实时折线：轮询接口或订阅消息通道，卸载时清理定时器与订阅
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { getByPath } from '../../../core/context';
import { styleToCss } from '../../../core/style';

const W = 100;
const H = 40;
const PAD_Y = 5;

const props = defineProps({
  node: { type: Object, required: true },
  data: { type: null, default: null },
  ctx: { type: Object, default: null },
  mode: { type: String, default: 'preview' },
  onEvent: { type: Function, default: () => {} },
});

const css = computed(() => styleToCss(props.node.style));

const capacity = computed(() => {
  const size = Number(props.node.props?.windowSize);
  return Number.isFinite(size) && size >= 2 ? Math.floor(size) : 30;
});

const values = ref([]);

function toNumber(raw) {
  if (raw == null || raw === '') return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (typeof raw === 'string') {
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  }
  if (typeof raw === 'object') {
    const field = props.node.props?.valueField || 'value';
    return toNumber(getByPath(raw, field));
  }
  return null;
}

function push(raw) {
  const number = toNumber(raw);
  if (number == null) return;
  const next = [...values.value, number];
  if (next.length > capacity.value) next.splice(0, next.length - capacity.value);
  values.value = next;
}

// 初始数据：数组直接作为窗口，单值追加到末尾
watch(
  () => props.data,
  (next) => {
    if (next == null) return;
    if (Array.isArray(next)) {
      values.value = next.map(toNumber).filter((item) => item != null).slice(-capacity.value);
      return;
    }
    push(next);
  },
  { immediate: true },
);

// 窗口变小时同步截断，避免数据越界
watch(capacity, (size) => {
  if (values.value.length > size) values.value = values.value.slice(-size);
});

const currentText = computed(() => {
  if (!values.value.length) return '—';
  const value = values.value[values.value.length - 1];
  return Number.isInteger(value) ? String(value) : String(Math.round(value * 100) / 100);
});

// 把窗口映射到固定坐标系，留出上下留白
const geometry = computed(() => {
  const list = values.value;
  if (!list.length) return null;
  const min = Math.min(...list);
  const max = Math.max(...list);
  const span = max - min;
  const ratioOf = (value) => (span === 0 ? 0.5 : (value - min) / span);
  const xOf = (index) => (list.length === 1 ? W : (index / (list.length - 1)) * W);
  const yOf = (value) => PAD_Y + (1 - ratioOf(value)) * (H - PAD_Y * 2);
  const coords = list.map((value, index) => ({ x: xOf(index), y: yOf(value) }));
  return { coords, last: coords[coords.length - 1] };
});

const points = computed(() => {
  if (!geometry.value) return '';
  return geometry.value.coords.map((point) => `${point.x},${point.y}`).join(' ');
});

const areaPoints = computed(() => {
  if (!geometry.value) return '';
  return `0,${H} ${points.value} ${W},${H}`;
});

const lastPoint = computed(() => geometry.value?.last || { x: 0, y: H / 2 });

// 轮询：请求能力由宿主注入，失败静默等待下一轮
let timer = null;

function stopPolling() {
  if (timer) {
    clearInterval(timer);
    timer = null;
  }
}

function startPolling() {
  stopPolling();
  const url = props.node.props?.url;
  if (!url || typeof props.ctx?.request !== 'function') return;
  const interval = Math.max(200, Number(props.node.props?.interval) || 2000);
  const tick = () => {
    Promise.resolve(props.ctx.request({ url, method: 'GET' }))
      .then((result) => push(result))
      .catch(() => {});
  };
  tick();
  timer = setInterval(tick, interval);
}

// 消息追加：通道由宿主的 bus 提供，容器作用域同样适用
let unsubscribe = null;

function resubscribe() {
  if (typeof unsubscribe === 'function') unsubscribe();
  unsubscribe = null;
  const channel = props.node.props?.channel;
  if (!channel || typeof props.ctx?.bus?.on !== 'function') return;
  unsubscribe = props.ctx.bus.on(channel, (payload) => push(payload));
}

onMounted(() => {
  startPolling();
  resubscribe();
});

onBeforeUnmount(() => {
  stopPolling();
  if (typeof unsubscribe === 'function') unsubscribe();
  unsubscribe = null;
});

watch(() => props.node.props?.url, startPolling);
watch(() => props.node.props?.interval, startPolling);
watch(() => props.node.props?.channel, resubscribe);
</script>

<style scoped>
.lc-realtime-line {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 6px;
  overflow: hidden;
}
.lc-realtime-line__head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  font-size: 12px;
  opacity: 0.85;
}
.lc-realtime-line__label {
  font-size: 11px;
  opacity: 0.7;
}
.lc-realtime-line__current {
  font-family: ui-monospace, 'SFMono-Regular', Consolas, monospace;
  font-size: 16px;
  font-weight: 600;
}
.lc-realtime-line__svg {
  flex: 1;
  width: 100%;
  min-height: 0;
}
.lc-realtime-line__line {
  fill: none;
  stroke: #38bdf8;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.lc-realtime-line__area {
  fill: #38bdf8;
  opacity: 0.12;
}
.lc-realtime-line__dot {
  fill: #38bdf8;
}
.lc-realtime-line__empty {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  opacity: 0.55;
}
</style>
