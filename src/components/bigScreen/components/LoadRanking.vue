<template>
  <BoardPanel title="机柜负载排行" sub="Load Ranking" :padded="false">
    <template #extra>
      <span class="lr-time" :class="{ 'is-replay': !isLive }">
        {{ isLive ? '实时' : `回放 ${hourLabel}` }}
      </span>
    </template>

    <div class="lr">
      <div class="lr-axis">
        <span class="lr-axis__track">
          <span class="lr-axis__tick" style="left: 0">0</span>
          <span class="lr-axis__tick is-limit" style="left: 80%">80 警戒线</span>
          <span class="lr-axis__tick" style="left: 100%">100%</span>
        </span>
      </div>

      <div class="lr-list">
        <button
          v-for="(r, i) in top"
          :key="r.id"
          class="lr-row"
          :class="{ 'is-over': r.load >= 80, 'is-selected': r.id === selectedRackId }"
          :title="`${r.id} · ${r.load.toFixed(1)}%`"
          @click="store.selectRack(r.id)"
        >
          <span class="lr-row__rank">{{ i + 1 }}</span>
          <span class="lr-row__id">{{ r.id }}</span>
          <span class="lr-row__track">
            <span class="lr-row__fill" :style="{ width: r.load + '%' }"></span>
            <span class="lr-row__limit" style="left: 80%"></span>
          </span>
          <span class="lr-row__val">{{ r.load.toFixed(1) }}%</span>
        </button>
      </div>

      <div class="lr-foot">
        <span>共 {{ ranked.length }} 台机柜</span>
        <span>其余 {{ rest.length }} 台最高 {{ restTop }}%</span>
      </div>
    </div>
  </BoardPanel>
</template>

<script setup>
  import { computed } from 'vue';
  import BoardPanel from './BoardPanel.vue';
  import { useIdcStore } from '../store/idcBoard';

  const store = useIdcStore();

  const ranked = computed(() => store.rankedRacks);
  // 240px 高度内最多放 8 行，其余用一行汇总说明，避免字号被压到不可读
  const top = computed(() => ranked.value.slice(0, 8));
  const rest = computed(() => ranked.value.slice(8));
  const restTop = computed(() =>
    rest.value.length ? Math.max(...rest.value.map((r) => r.load)).toFixed(1) : '—',
  );

  const selectedRackId = computed(() => store.selectedRackId);
  const isLive = computed(() => store.isLive);
  const hourLabel = computed(() => store.hourLabel);
</script>

<style scoped lang="scss">
  .lr-time {
    font-size: 10px;
    color: var(--ds-text-3);
    font-variant-numeric: tabular-nums;

    &.is-replay {
      color: var(--ds-brand);
    }
  }

  .lr {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    padding: 8px 12px 10px;
  }

  // 刻度与行共用列宽：16 / 30 / 1fr / 44
  .lr-axis {
    flex: none;
    display: grid;
    grid-template-columns: 16px 30px 1fr 44px;
    column-gap: 8px;
    margin-bottom: 6px;
  }

  .lr-axis__track {
    grid-column: 3;
    position: relative;
    height: 12px;
  }

  .lr-axis__tick {
    position: absolute;
    top: 0;
    transform: translateX(-50%);
    font-size: 9px;
    color: var(--ds-text-4);
    white-space: nowrap;

    &:first-child {
      transform: none;
    }

    &:last-child {
      transform: translateX(-100%);
    }

    &.is-limit {
      color: var(--ds-warn);
    }
  }

  .lr-list {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }

  .lr-row {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: 16px 30px 1fr 44px;
    column-gap: 8px;
    align-items: center;
    padding: 0;
    background: none;
    border: 0;
    border-radius: var(--ds-r-sm);
    font-family: inherit;
    text-align: left;
    cursor: pointer;

    &:hover {
      background: var(--ds-surface-2);
    }

    &.is-selected {
      background: var(--ds-surface-2);

      .lr-row__id {
        color: var(--ds-brand);
      }
    }
  }

  .lr-row__rank {
    font-size: 9px;
    color: var(--ds-text-4);
    text-align: center;
    font-variant-numeric: tabular-nums;
  }

  .lr-row__id {
    font-size: 10px;
    color: var(--ds-text-2);
    font-variant-numeric: tabular-nums;
  }

  .lr-row__track {
    position: relative;
    height: 6px;
    border-radius: 2px;
    background: var(--ds-track);
  }

  .lr-row__fill {
    position: absolute;
    inset: 0 auto 0 0;
    border-radius: 2px;
    background: var(--ds-text-3);
    transition: width 0.25s ease;
  }

  // 每行都画同一位置的阈值线，行与行之间无间隙，视觉上连成一条完整警戒线
  .lr-row__limit {
    position: absolute;
    top: -9px;
    bottom: -9px;
    width: 1px;
    background: var(--ds-warn);
    opacity: 0.5;
  }

  .lr-row__val {
    font-size: 10px;
    text-align: right;
    color: var(--ds-text-2);
    font-variant-numeric: tabular-nums;
  }

  .lr-row.is-over {
    .lr-row__fill {
      background: var(--ds-warn);
    }

    .lr-row__val {
      color: var(--ds-warn);
    }
  }

  .lr-foot {
    flex: none;
    display: flex;
    justify-content: space-between;
    padding-top: 6px;
    margin-top: 4px;
    border-top: 1px solid var(--ds-line-1);
    font-size: 9px;
    color: var(--ds-text-4);
    font-variant-numeric: tabular-nums;
  }
</style>
