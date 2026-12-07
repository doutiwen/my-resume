<template>
  <div class="ds-viewport">
    <div
      class="ds-screen"
      :style="{ transform: `scale(${scale})`, width: designWidth + 'px', height: designHeight + 'px' }"
    >
      <header class="ds-header">
        <div class="ds-header__title">
          <h1>数据中心运维监控</h1>
          <span>IDC OPERATIONS · 华东 01 机房</span>
        </div>

        <div class="ds-stats">
          <div v-for="s in stats" :key="s.label" class="ds-stat">
            <span class="ds-stat__label">{{ s.label }}</span>
            <span class="ds-stat__value" :class="s.tone">
              {{ s.value }}<i>{{ s.unit }}</i>
            </span>
          </div>
        </div>

        <div class="ds-header__side">
          <span class="ds-clock"><i></i>{{ clockText }}</span>
          <ThemeSwitch />
        </div>
      </header>

      <main class="ds-main">
        <div class="ds-col ds-col--left">
          <HealthPanel class="p-health" />
          <AlertQueue class="p-fill" />
        </div>

        <div class="ds-col ds-col--center">
          <SpaceIndex3D class="p-fill" />
          <TimeBand class="p-time" />
        </div>

        <div class="ds-col ds-col--right">
          <RackDetail class="p-detail" />
          <LoadRanking class="p-rank" />
          <EventStream class="p-fill" />
        </div>
      </main>
    </div>
  </div>
</template>

<script setup>
  import { computed, onMounted, onUnmounted } from 'vue';
  import HealthPanel from './common/components/HealthPanel.vue';
  import AlertQueue from './common/components/AlertQueue.vue';
  import SpaceIndex3D from './common/components/SpaceIndex3D.vue';
  import TimeBand from './common/components/TimeBand.vue';
  import RackDetail from './common/components/RackDetail.vue';
  import LoadRanking from './common/components/LoadRanking.vue';
  import EventStream from './common/components/EventStream.vue';
  import ThemeSwitch from './common/components/ThemeSwitch.vue';
  import { useIdcStore } from './common/store/idcBoard';
  import { useScreenScale } from './common/composables/useScreenScale';
  // 主题变量：全站只有这一份色板定义，必须在页面样式之前注入
  import './common/theme/tokens.css';

  const store = useIdcStore();
  const { scale, designWidth, designHeight } = useScreenScale();

  // 时钟直接复用 store 的秒级心跳，页面里不再单独维护定时器
  const clockText = computed(() => {
    const d = new Date(store.clock);
    return [d.getHours(), d.getMinutes(), d.getSeconds()]
      .map((n) => String(n).padStart(2, '0'))
      .join(':');
  });

  const health = computed(() => store.health);

  const stats = computed(() => [
    { label: '机柜', value: health.value.onlineCount, unit: `/ ${store.racks.length} 台`, tone: '' },
    { label: '活动告警', value: health.value.activeCount, unit: '条', tone: 'is-warn' },
    { label: 'PUE', value: store.pueNow.toFixed(2), unit: '', tone: '' },
    { label: '总功耗', value: store.snapshot.facilityPower, unit: 'kW', tone: '' },
  ]);

  onMounted(() => store.start());
  onUnmounted(() => store.stop());
</script>

<style lang="scss">
  /* 主题切换只过渡颜色相关属性，绝不用 transition: all，避免布局参与动画 */
  .ds-screen,
  .ds-screen * {
    transition-property: background-color, border-color, color, fill, stroke, box-shadow;
    transition-duration: 0.18s;
    transition-timing-function: ease;
  }
</style>

<style scoped lang="scss">
  .ds-viewport {
    position: fixed;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    background: var(--ds-bg);
    overflow: hidden;
  }

  .ds-screen {
    flex: none;
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 14px 16px 16px;
    background: var(--ds-bg);
    transform-origin: center center;
    color: var(--ds-text-1);
    font-variant-numeric: tabular-nums;
  }

  /* ---------- 顶部 ---------- */
  .ds-header {
    flex: none;
    height: 58px;
    display: flex;
    align-items: center;
    gap: 28px;
  }

  .ds-header__title {
    display: flex;
    flex-direction: column;
    gap: 3px;

    h1 {
      font-size: 20px;
      font-weight: 700;
      letter-spacing: 0.14em;
      color: var(--ds-text-1);
    }

    span {
      font-size: 9px;
      letter-spacing: 0.18em;
      color: var(--ds-text-4);
    }
  }

  .ds-stats {
    display: flex;
    align-items: center;
    gap: 26px;
    margin-left: 12px;
    padding-left: 28px;
    border-left: 1px solid var(--ds-line-2);
  }

  .ds-stat {
    display: flex;
    align-items: baseline;
    gap: 6px;

    &__label {
      font-size: 11px;
      color: var(--ds-text-3);
    }

    &__value {
      font-size: 17px;
      font-weight: 600;
      color: var(--ds-text-1);

      i {
        margin-left: 3px;
        font-style: normal;
        font-size: 10px;
        color: var(--ds-text-4);
      }

      &.is-warn {
        color: var(--ds-warn);
      }
    }
  }

  .ds-header__side {
    margin-left: auto;
    display: flex;
    align-items: center;
    gap: 14px;
  }

  .ds-clock {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    letter-spacing: 0.06em;
    color: var(--ds-text-2);

    i {
      width: 5px;
      height: 5px;
      border-radius: 50%;
      background: var(--ds-ok);
      animation: ds-pulse 2s ease-in-out infinite;
    }
  }

  @keyframes ds-pulse {
    0%,
    100% {
      opacity: 1;
    }
    50% {
      opacity: 0.3;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .ds-clock i {
      animation: none;
    }
  }

  /* ---------- 主体三列：宽度刻意不等分 ---------- */
  .ds-main {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: 384px 1fr 430px;
    gap: 14px;
  }

  .ds-col {
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }

  .p-fill {
    flex: 1;
    min-height: 0;
  }

  .p-health {
    flex: none;
    height: 196px;
  }

  .p-time {
    flex: none;
    height: 158px;
  }

  .p-detail {
    flex: none;
    height: 246px;
  }

  .p-rank {
    flex: none;
    height: 254px;
  }
</style>
