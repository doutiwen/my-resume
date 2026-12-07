<template>
  <BoardPanel title="运行健康度" sub="Health">
    <template #extra>
      <span class="hp-sla">SLA {{ health.availability }}%</span>
    </template>

    <div class="hp">
      <div class="hp-score">
        <div class="hp-score__num" :class="`is-${gradeKey}`">{{ health.score }}</div>
        <div class="hp-score__meta">
          <span class="hp-chip" :class="`is-${gradeKey}`">{{ health.grade }}</span>
          <span class="hp-score__unit">/100</span>
        </div>
        <div class="hp-score__hint">
          {{ health.criticalCount }} 严重 · {{ health.warningCount }} 预警
        </div>
      </div>

      <ul class="hp-metrics">
        <li v-for="m in health.metrics" :key="m.key" class="hp-metric">
          <div class="hp-metric__top">
            <span class="hp-metric__name">{{ m.name }}</span>
            <span class="hp-metric__value" :class="`is-${m.status}`">
              {{ format(m) }}<i>{{ m.unit }}</i>
            </span>
          </div>
          <div class="hp-metric__track">
            <!-- 危险区：低于下限的区间直接着色，代替额外的说明文字 -->
            <span class="hp-metric__zone" :style="{ width: pctOf(m, m.floor) + '%' }"></span>
            <span
              class="hp-metric__bar"
              :class="`is-${m.status}`"
              :style="{ width: pctOf(m, m.value) + '%' }"
            ></span>
            <!-- 目标线：实际值越过这条线才算达标 -->
            <span class="hp-metric__target" :style="{ left: pctOf(m, m.target) + '%' }"></span>
          </div>
          <div class="hp-metric__foot">
            <span>{{ m.note }}</span>
            <span>目标 ≥ {{ m.target }}{{ m.unit }}</span>
          </div>
        </li>
      </ul>
    </div>
  </BoardPanel>
</template>

<script setup>
  import { computed } from 'vue';
  import BoardPanel from './BoardPanel.vue';
  import { useIdcStore } from '../store/idcBoard';

  const store = useIdcStore();
  const health = computed(() => store.health);

  // 分数档位只决定颜色，不改文案，保证“颜色 = 状态”的唯一语义
  const gradeKey = computed(() => {
    const s = health.value.score;
    if (s >= 85) return 'ok';
    if (s >= 70) return 'warn';
    return 'danger';
  });

  const format = (m) => m.value.toFixed(m.decimals);

  // 指标统一映射到 0~100，便于共用同一条轨道
  const pctOf = (m, v) => Math.min(100, Math.max(0, ((v - m.min) / (m.max - m.min)) * 100));
</script>

<style scoped lang="scss">
  .hp-sla {
    font-size: 10px;
    color: var(--ds-text-3);
    font-variant-numeric: tabular-nums;
  }

  .hp {
    flex: 1;
    min-height: 0;
    display: flex;
    gap: 14px;
  }

  .hp-score {
    width: 98px;
    flex: none;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 4px;
  }

  .hp-score__num {
    font-size: 50px;
    font-weight: 700;
    line-height: 1;
    letter-spacing: -0.03em;
    font-variant-numeric: tabular-nums;

    &.is-ok {
      color: var(--ds-text-1);
    }
    &.is-warn {
      color: var(--ds-warn);
    }
    &.is-danger {
      color: var(--ds-danger);
    }
  }

  .hp-score__meta {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .hp-chip {
    font-size: 11px;
    padding: 1px 6px;
    border-radius: 2px;
    border: 1px solid transparent;

    &.is-ok {
      color: var(--ds-ok);
      background: var(--ds-ok-soft);
      border-color: var(--ds-ok-soft);
    }
    &.is-warn {
      color: var(--ds-warn);
      background: var(--ds-warn-soft);
      border-color: var(--ds-warn-soft);
    }
    &.is-danger {
      color: var(--ds-danger);
      background: var(--ds-danger-soft);
      border-color: var(--ds-danger-soft);
    }
  }

  .hp-score__unit {
    font-size: 10px;
    color: var(--ds-text-4);
  }

  .hp-score__hint {
    font-size: 10px;
    color: var(--ds-text-4);
    white-space: nowrap;
  }

  .hp-metrics {
    flex: 1;
    min-width: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }

  .hp-metric__top {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
  }

  .hp-metric__name {
    font-size: 11px;
    color: var(--ds-text-2);
  }

  .hp-metric__value {
    font-size: 14px;
    font-weight: 600;
    color: var(--ds-text-1);
    font-variant-numeric: tabular-nums;

    i {
      font-style: normal;
      font-size: 10px;
      margin-left: 1px;
      color: var(--ds-text-3);
    }

    &.is-warn {
      color: var(--ds-warn);
    }
    &.is-danger {
      color: var(--ds-danger);
    }
  }

  .hp-metric__track {
    position: relative;
    height: 6px;
    margin: 5px 0 4px;
    border-radius: 2px;
    background: var(--ds-track);
    overflow: hidden;
  }

  .hp-metric__zone {
    position: absolute;
    inset: 0 auto 0 0;
    background: var(--ds-danger-soft);
  }

  .hp-metric__bar {
    position: absolute;
    inset: 0 auto 0 0;
    border-radius: 2px;
    background: var(--ds-brand);
    transition: width 0.3s ease;

    &.is-warn {
      background: var(--ds-warn);
    }
    &.is-danger {
      background: var(--ds-danger);
    }
  }

  .hp-metric__target {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 1px;
    background: var(--ds-text-2);
  }

  .hp-metric__foot {
    display: flex;
    justify-content: space-between;
    font-size: 9px;
    color: var(--ds-text-4);
  }
</style>
