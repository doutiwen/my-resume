<template>
  <BoardPanel title="PUE 与机房温区" sub="24h Timeline" :padded="false">
    <template #extra>
      <span class="tb-pue">
        PUE <b>{{ pueNow.toFixed(2) }}</b>
        <i :class="{ 'is-up': pueDelta > 0.01 }">
          {{ pueDelta > 0 ? '+' : '' }}{{ pueDelta.toFixed(2) }}
        </i>
      </span>
      <span class="tb-hint">{{ hourLabel }} · {{ isLive ? '实时' : '回放' }}</span>
      <button class="tb-live" :class="{ 'is-off': isLive }" @click="store.backToLive()">
        {{ isLive ? '跟随实时' : '回到实时' }}
      </button>
    </template>

    <div class="tb">
      <div class="tb-gutter">
        <span class="tb-gutter__pue">PUE</span>
        <span class="tb-gutter__heat">温区</span>
      </div>

      <div ref="plotRef" class="tb-plot" @pointerdown="onPointerDown" @pointermove="onPointerMove">
        <!-- 折线用 SVG，面积填充只做 8% 提示，不抢信息的注意力 -->
        <svg class="tb-chart" viewBox="0 0 960 58" preserveAspectRatio="none">
          <path class="tb-chart__area" :d="areaPath" />
          <line class="tb-chart__target" x1="0" :y1="targetY" x2="960" :y2="targetY" />
          <path class="tb-chart__line" :d="linePath" />
        </svg>

        <span class="tb-target-label" :style="{ top: (targetY / 58) * 100 + '%' }">目标 ≤ 1.40</span>

        <!-- 当前位置点：同时标出“实时值”，避免折线末端无读数 -->
        <span v-if="isLive" class="tb-dot" :style="liveDotStyle"></span>

        <div class="tb-heat">
          <div v-for="row in heatRows" :key="row.col" class="tb-heat__row">
            <span
              v-for="(v, i) in row.values"
              :key="i"
              class="tb-heat__cell"
              :class="`is-lv${level(v)}`"
              :title="`${row.label} · ${hours[i]} · ${v == null ? '无数据' : v.toFixed(1) + '℃'}`"
            ></span>
          </div>
        </div>

        <!-- 时间游标：贯穿折线与热力带，明确“当前读数属于哪一列” -->
        <div class="tb-cursor" :style="{ left: cursorLeft }">
          <span class="tb-cursor__cap"></span>
        </div>
      </div>

      <div class="tb-hours">
        <span
          v-for="t in hourTicks"
          :key="t.label"
          class="tb-hours__item"
          :class="{ 'is-end': t.isEnd }"
          :style="{ left: t.left }"
        >
          {{ t.label }}
        </span>
      </div>
    </div>
  </BoardPanel>
</template>

<script setup>
  import { computed, onMounted, onUnmounted, ref } from 'vue';
  import BoardPanel from './BoardPanel.vue';
  import { useIdcStore } from '../store/idcBoard';

  const store = useIdcStore();
  const plotRef = ref(null);

  const series = computed(() => store.series);
  const hours = computed(() => series.value.hourLabels);
  const heatRows = computed(() => store.heatRows);
  const isLive = computed(() => store.isLive);
  const hourLabel = computed(() => store.hourLabel);
  const pueNow = computed(() => store.pueNow);
  const pueDelta = computed(() => store.pueDelta);

  // PUE 纵轴固定 1.30~1.42，刻度不随数据跳动，便于跨日对比
  const PLOT_H = 58;
  const Y_MIN = 1.3;
  const Y_MAX = 1.42;
  const yOf = (v) => PLOT_H - ((Math.min(Y_MAX, Math.max(Y_MIN, v)) - Y_MIN) / (Y_MAX - Y_MIN)) * PLOT_H;

  // 折线点位放在每格中心，与下方热力带的列严格对齐
  const points = computed(() =>
    series.value.pue.map((v, i) => [((i + 0.5) / 24) * 960, yOf(v)]),
  );

  const linePath = computed(() =>
    points.value.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' '),
  );

  const areaPath = computed(() => {
    if (!points.value.length) return '';
    const first = points.value[0][0].toFixed(1);
    const last = points.value[points.value.length - 1][0].toFixed(1);
    return `${linePath.value} L${last},${PLOT_H} L${first},${PLOT_H} Z`;
  });

  const targetY = computed(() => yOf(1.4));

  const cursorLeft = computed(() => `${((store.selectedHour + 0.5) / 24) * 100}%`);

  // 每 4 小时一个刻度，另外补上最右端（当前小时），避免右边界无标注
  const hourTicks = computed(() =>
    series.value.hourLabels
      .map((label, i) => ({
        label,
        left: `${((i + 0.5) / 24) * 100}%`,
        isEnd: i === 23,
        i,
      }))
      .filter((t) => t.i % 4 === 0 || t.isEnd),
  );

  const liveDotStyle = computed(() => ({
    left: `${((23 + 0.5) / 24) * 100}%`,
    top: `${(yOf(series.value.pue[23]) / PLOT_H) * 100}%`,
  }));

  // 温度分档：只有 >=28℃ 才进入暖色区，保证“变热 = 需要注意”
  const level = (v) => {
    if (v == null) return 0;
    if (v < 23) return 1;
    if (v < 26) return 2;
    if (v < 28) return 3;
    return 4;
  };

  // 指针拖动：按位置换算成小时索引，松手即停留
  let dragging = false;

  const applyPointer = (e) => {
    const el = plotRef.value;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = (e.clientX - rect.left) / rect.width;
    store.setHour(Math.floor(ratio * 24));
  };

  const onPointerDown = (e) => {
    dragging = true;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    applyPointer(e);
  };

  const onPointerMove = (e) => {
    if (!dragging) return;
    applyPointer(e);
  };

  const stopDrag = () => {
    dragging = false;
  };

  // 指针在图表外松开也要结束拖动，监听挂在 window 上并在卸载时移除
  onMounted(() => {
    window.addEventListener('pointerup', stopDrag);
    window.addEventListener('pointercancel', stopDrag);
  });

  onUnmounted(() => {
    window.removeEventListener('pointerup', stopDrag);
    window.removeEventListener('pointercancel', stopDrag);
  });
</script>

<style scoped lang="scss">
  .tb-pue {
    font-size: 11px;
    color: var(--ds-text-3);
    font-variant-numeric: tabular-nums;

    b {
      margin-left: 3px;
      font-size: 14px;
      font-weight: 600;
      color: var(--ds-text-1);
    }

    i {
      margin-left: 4px;
      font-style: normal;
      font-size: 10px;
      color: var(--ds-text-4);

      &.is-up {
        color: var(--ds-warn);
      }
    }
  }

  .tb-hint {
    font-size: 10px;
    color: var(--ds-text-4);
  }

  .tb-live {
    padding: 2px 8px;
    font-size: 10px;
    font-family: inherit;
    color: var(--ds-brand);
    background: var(--ds-brand-soft);
    border: 1px solid transparent;
    border-radius: 2px;
    cursor: pointer;

    &.is-off {
      color: var(--ds-text-4);
      background: transparent;
      border-color: var(--ds-line-2);
      cursor: default;
    }
  }

  .tb {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: 26px 1fr;
    grid-template-rows: 1fr 12px;
    column-gap: 8px;
    padding: 6px 12px 6px;
  }

  .tb-gutter {
    grid-column: 1;
    grid-row: 1;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: 2px 0 0;
    font-size: 9px;
    color: var(--ds-text-4);

    &__pue,
    &__heat {
      letter-spacing: 0.04em;
    }
  }

  .tb-plot {
    position: relative;
    grid-column: 2;
    grid-row: 1;
    display: flex;
    flex-direction: column;
    gap: 5px;
    cursor: ew-resize;
    user-select: none;
  }

  .tb-chart {
    flex: 1;
    min-height: 0;
    width: 100%;
    display: block;
    overflow: visible;
  }

  .tb-chart__area {
    fill: var(--ds-s1);
    opacity: 0.08;
  }

  .tb-chart__line {
    fill: none;
    stroke: var(--ds-s1);
    stroke-width: 1.4;
    stroke-linejoin: round;
    stroke-linecap: round;
    vector-effect: non-scaling-stroke;
  }

  .tb-chart__target {
    stroke: var(--ds-line-3);
    stroke-width: 1;
    stroke-dasharray: 3 4;
    vector-effect: non-scaling-stroke;
  }

  .tb-target-label {
    position: absolute;
    right: 0;
    transform: translateY(-130%);
    padding-left: 4px;
    background: var(--ds-surface-1);
    font-size: 9px;
    color: var(--ds-text-4);
    pointer-events: none;
  }

  .tb-dot {
    position: absolute;
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--ds-s1);
    box-shadow: 0 0 0 3px var(--ds-brand-soft);
    transform: translate(-50%, -50%);
    pointer-events: none;
  }

  .tb-heat {
    flex: none;
    height: 40px;
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .tb-heat__row {
    flex: 1;
    display: flex;
    gap: 1px;
  }

  .tb-heat__cell {
    flex: 1;
    min-width: 0;
    border-radius: 1px;
    background: var(--ds-heat-0);

    &.is-lv1 {
      background: var(--ds-heat-1);
    }
    &.is-lv2 {
      background: var(--ds-heat-2);
    }
    &.is-lv3 {
      background: var(--ds-heat-3);
    }
    &.is-lv4 {
      background: var(--ds-heat-4);
    }
  }

  .tb-cursor {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 1px;
    background: var(--ds-brand);
    opacity: 0.75;
    pointer-events: none;
  }

  .tb-cursor__cap {
    position: absolute;
    top: 0;
    left: 50%;
    width: 5px;
    height: 5px;
    border-radius: 1px;
    background: var(--ds-brand);
    transform: translateX(-50%) rotate(45deg);
  }

  .tb-hours {
    position: relative;
    grid-column: 2;
    grid-row: 2;
  }

  .tb-hours__item {
    position: absolute;
    top: 1px;
    transform: translateX(-50%);
    font-size: 9px;
    color: var(--ds-text-4);
    font-variant-numeric: tabular-nums;

    &.is-end {
      transform: translateX(-100%);
      color: var(--ds-text-3);
    }
  }
</style>
