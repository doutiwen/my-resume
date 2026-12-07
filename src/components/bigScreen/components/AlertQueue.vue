<template>
  <BoardPanel title="告警队列" sub="Alert Queue" :padded="false">
    <template #extra>
      <span class="aq-sum">
        <b class="is-danger">{{ activeCount }}</b> 未确认
        <span class="aq-sum__sep">/</span>
        共 {{ alertRows.length }} 条
      </span>
    </template>

    <div class="aq">
      <div class="aq-head">
        <span class="aq-head__time">时间</span>
        <span class="aq-head__lv">等级</span>
        <span class="aq-head__obj">对象</span>
        <span class="aq-head__dur">持续</span>
      </div>

      <div class="aq-list scroll-thin">
        <button
          v-for="a in alertRows"
          :key="a.id"
          class="aq-row"
          :class="[`is-${a.level}`, { 'is-ack': a.ack, 'is-selected': a.rackId === selectedRackId }]"
          :title="a.desc"
          @click="store.selectRack(a.rackId)"
        >
          <span class="aq-row__bar"></span>
          <span class="aq-row__time">{{ a.time }}</span>
          <span class="aq-row__lv">{{ levelText[a.level] }}</span>
          <span class="aq-row__obj"><b>{{ a.rackId }}</b>{{ a.rackName }}</span>
          <span class="aq-row__dur">{{ a.duration }}</span>
          <span class="aq-row__desc"><i class="aq-row__tag">{{ a.tag }}</i>{{ a.desc }}</span>
          <span class="aq-row__ack">{{ a.ack ? '已确认' : '待确认' }}</span>
        </button>
      </div>

      <!-- 24h 告警密度：让队列同时具备“什么时候开始变坏”的时间感 -->
      <div class="aq-trend">
        <div class="aq-trend__label">
          <span>24h 告警密度</span>
          <b>当前 {{ series.activeAlerts[series.activeAlerts.length - 1] }} 条</b>
        </div>
        <div class="aq-trend__bars">
          <span
            v-for="(v, i) in series.activeAlerts"
            :key="i"
            class="aq-trend__bar"
            :class="{ 'is-now': i === series.activeAlerts.length - 1, 'is-high': v >= 4 }"
            :style="{ height: Math.max(8, (v / trendMax) * 100) + '%' }"
            :title="`${series.hourLabels[i]} · ${v} 条`"
          ></span>
        </div>
      </div>
    </div>
  </BoardPanel>
</template>

<script setup>
  import { computed } from 'vue';
  import BoardPanel from './BoardPanel.vue';
  import { useIdcStore } from '../store/idcBoard';

  const store = useIdcStore();

  const alertRows = computed(() => store.alertRows);
  const series = computed(() => store.series);
  const selectedRackId = computed(() => store.selectedRackId);
  const activeCount = computed(() => alertRows.value.filter((a) => !a.ack).length);

  // 条形高度按 24h 内的最大值归一，避免出现满屏顶格
  const trendMax = computed(() => Math.max(...series.value.activeAlerts, 1));

  const levelText = { critical: '严重', warning: '预警', info: '提示' };
</script>

<style scoped lang="scss">
  .aq-sum {
    font-size: 11px;
    color: var(--ds-text-3);

    b {
      font-size: 12px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;

      &.is-danger {
        color: var(--ds-danger);
      }
    }
  }

  .aq-sum__sep {
    margin: 0 3px;
    color: var(--ds-text-4);
  }

  .aq {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }

  // 表头与行共用同一套列宽，保证纵向对齐
  .aq-head {
    flex: none;
    display: grid;
    grid-template-columns: 3px 40px 32px 60px 1fr 46px;
    column-gap: 8px;
    align-items: center;
    height: 26px;
    padding: 0 12px;
    font-size: 10px;
    color: var(--ds-text-4);
    border-bottom: 1px solid var(--ds-line-1);
  }

  .aq-head__time {
    grid-column: 2;
  }
  .aq-head__lv {
    grid-column: 3;
  }
  .aq-head__obj {
    grid-column: 4;
  }
  .aq-head__dur {
    grid-column: 6;
    text-align: right;
  }

  .aq-list {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
  }

  .aq-row {
    width: 100%;
    display: grid;
    grid-template-columns: 3px 40px 32px 60px 1fr 46px;
    column-gap: 8px;
    grid-template-rows: auto auto;
    align-items: center;
    padding: 8px 12px;
    background: none;
    border: 0;
    border-bottom: 1px solid var(--ds-line-1);
    font-family: inherit;
    text-align: left;
    cursor: pointer;

    &:hover {
      background: var(--ds-surface-2);
    }

    &.is-selected {
      background: var(--ds-surface-2);

      .aq-row__bar {
        box-shadow: 0 0 0 1px var(--ds-line-3);
      }
    }
  }

  .aq-row__bar {
    grid-column: 1;
    grid-row: 1 / span 2;
    align-self: stretch;
    width: 3px;
    border-radius: 2px;
    background: var(--ds-text-4);
  }

  .aq-row.is-critical .aq-row__bar {
    background: var(--ds-danger);
  }
  .aq-row.is-warning .aq-row__bar {
    background: var(--ds-warn);
  }

  .aq-row__time {
    grid-column: 2;
    grid-row: 1;
    font-size: 11px;
    color: var(--ds-text-3);
    font-variant-numeric: tabular-nums;
  }

  .aq-row__lv {
    grid-column: 3;
    grid-row: 1;
    justify-self: start;
    font-size: 10px;
    padding: 0 4px;
    line-height: 15px;
    border-radius: 2px;
    color: var(--ds-text-2);
    background: var(--ds-surface-3);
    white-space: nowrap;
  }

  .aq-row.is-critical .aq-row__lv {
    color: var(--ds-danger);
    background: var(--ds-danger-soft);
  }
  .aq-row.is-warning .aq-row__lv {
    color: var(--ds-warn);
    background: var(--ds-warn-soft);
  }

  .aq-row__obj {
    grid-column: 4;
    grid-row: 1;
    font-size: 11px;
    color: var(--ds-text-3);
    white-space: nowrap;

    b {
      margin-right: 3px;
      font-weight: 600;
      color: var(--ds-text-1);
    }
  }

  .aq-row__dur {
    grid-column: 6;
    grid-row: 1;
    text-align: right;
    font-size: 11px;
    color: var(--ds-text-3);
    font-variant-numeric: tabular-nums;
  }

  .aq-row__desc {
    grid-column: 2 / span 4;
    grid-row: 2;
    margin-top: 4px;
    font-size: 12px;
    color: var(--ds-text-1);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .aq-row__tag {
    margin-right: 5px;
    font-style: normal;
    font-size: 10px;
    color: var(--ds-text-4);
  }

  .aq-row__ack {
    grid-column: 6;
    grid-row: 2;
    margin-top: 4px;
    text-align: right;
    font-size: 10px;
    color: var(--ds-text-4);
  }

  // 已确认只降低权重，不改等级颜色，避免“已确认 = 已恢复”的误读
  .aq-row.is-ack .aq-row__desc,
  .aq-row.is-ack .aq-row__obj b {
    color: var(--ds-text-2);
  }

  .aq-row.is-ack .aq-row__bar,
  .aq-row.is-ack .aq-row__lv {
    opacity: 0.45;
  }

  .aq-trend {
    flex: none;
    height: 56px;
    padding: 6px 12px 8px;
    border-top: 1px solid var(--ds-line-1);
  }

  .aq-trend__label {
    display: flex;
    justify-content: space-between;
    font-size: 10px;
    color: var(--ds-text-4);
    margin-bottom: 5px;

    b {
      font-weight: 600;
      color: var(--ds-warn);
      font-variant-numeric: tabular-nums;
    }
  }

  .aq-trend__bars {
    display: flex;
    align-items: flex-end;
    gap: 2px;
    height: 28px;
  }

  .aq-trend__bar {
    flex: 1;
    min-width: 0;
    border-radius: 1px;
    background: var(--ds-track);

    &.is-high {
      background: var(--ds-warn-soft);
    }

    &.is-now {
      background: var(--ds-warn);
    }
  }
</style>
