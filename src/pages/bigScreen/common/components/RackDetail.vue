<template>
  <BoardPanel title="机柜详情" sub="Rack Detail">
    <template #extra>
      <span class="rd-time" :class="{ 'is-replay': !isLive }">
        {{ isLive ? '实时' : `回放 ${hourLabel}` }}
      </span>
      <span class="rd-chip" :class="`is-${rack.status}`">{{ statusText[rack.status] }}</span>
    </template>

    <div class="rd">
      <div class="rd-id">
        <b>{{ rack.id }}</b>
        <span>{{ rack.name }}</span>
        <i>{{ rack.kind }} · 额定 {{ rack.capacity }} kW</i>
        <em v-if="relatedAlerts">关联告警 {{ relatedAlerts }} 条</em>
      </div>

      <div v-for="d in dims" :key="d.key" class="rd-row" :class="{ 'is-offline': d.value == null }">
        <div class="rd-row__top">
          <span class="rd-row__name">{{ d.name }}</span>
          <span class="rd-row__val" :class="`is-${d.status}`">
            {{ d.value == null ? '—' : d.value.toFixed(d.decimals) }}<i>{{ d.unit }}</i>
          </span>
        </div>

        <div class="rd-row__track">
          <!-- 灰色区间带 = 历史 P10~P90，用来判断“这是不是常态” -->
          <span
            v-if="d.p10 != null"
            class="rd-row__band"
            :style="{ left: pct(d, d.p10) + '%', width: pct(d, d.p90) - pct(d, d.p10) + '%' }"
          ></span>
          <span
            v-if="d.value != null"
            class="rd-row__fill"
            :class="`is-${d.status}`"
            :style="{ width: pct(d, d.value) + '%' }"
          ></span>
          <span class="rd-row__limit" :style="{ left: pct(d, d.limit) + '%' }"></span>
        </div>

        <div class="rd-row__foot">
          <span v-if="d.p10 != null">P10~P90 {{ d.p10 }} ~ {{ d.p90 }} {{ d.unit }}</span>
          <span v-else>无采样数据</span>
          <span>阈值 {{ d.limit }} {{ d.unit }}</span>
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

  const rack = computed(() => store.selectedRack);
  const isLive = computed(() => store.isLive);
  const hourLabel = computed(() => store.hourLabel);

  // 详情跟随时间带：拖动滑块即回看该小时的机柜状态
  const dims = computed(() => {
    const r = rack.value;
    const h = store.selectedHour;
    const items = [
      { key: 'temp', name: '进风温度', unit: '℃', min: 18, max: 34, limit: 27, danger: 30, decimals: 1 },
      { key: 'load', name: '负载率', unit: '%', min: 0, max: 100, limit: 80, danger: 90, decimals: 1 },
      { key: 'power', name: '功耗', unit: 'kW', min: 0, max: r.capacity, limit: +(r.capacity * 0.8).toFixed(2), danger: r.capacity, decimals: 2 },
    ];

    return items.map((d) => {
      const series = r[`${d.key}Series`];
      const value = series ? series[h] : null;
      const p10 = r[`${d.key}P10`];
      const p90 = r[`${d.key}P90`];
      let status = 'normal';
      if (value != null && value >= d.danger) status = 'danger';
      else if (value != null && value >= d.limit) status = 'warn';
      return { ...d, value, p10, p90, status };
    });
  });

  const relatedAlerts = computed(
    () => store.snapshot.alerts.filter((a) => a.rackId === rack.value.id && a.level !== 'info').length,
  );

  const pct = (d, v) => Math.min(100, Math.max(0, ((v - d.min) / (d.max - d.min)) * 100));

  const statusText = { normal: '正常', warning: '预警', critical: '严重', offline: '离线' };
</script>

<style scoped lang="scss">
  .rd-time {
    font-size: 10px;
    color: var(--ds-text-3);
    font-variant-numeric: tabular-nums;

    &.is-replay {
      color: var(--ds-brand);
    }
  }

  .rd-chip {
    font-size: 10px;
    padding: 1px 6px;
    border-radius: 2px;
    border: 1px solid var(--ds-line-2);
    color: var(--ds-text-3);

    &.is-warning {
      color: var(--ds-warn);
      border-color: var(--ds-warn-soft);
      background: var(--ds-warn-soft);
    }
    &.is-critical {
      color: var(--ds-danger);
      border-color: var(--ds-danger-soft);
      background: var(--ds-danger-soft);
    }
    &.is-offline {
      border-style: dashed;
      color: var(--ds-text-4);
    }
  }

  .rd {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
  }

  .rd-id {
    display: flex;
    align-items: baseline;
    gap: 8px;

    b {
      font-size: 16px;
      font-weight: 600;
      color: var(--ds-text-1);
      font-variant-numeric: tabular-nums;
    }

    span {
      font-size: 11px;
      color: var(--ds-text-2);
    }

    i {
      font-style: normal;
      font-size: 10px;
      color: var(--ds-text-4);
    }

    em {
      margin-left: auto;
      font-style: normal;
      font-size: 10px;
      color: var(--ds-warn);
    }
  }

  .rd-row {
    padding-top: 6px;
    border-top: 1px dashed var(--ds-line-1);

    &.is-offline {
      opacity: 0.5;
    }
  }

  .rd-row__top {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
  }

  .rd-row__name {
    font-size: 11px;
    color: var(--ds-text-2);
  }

  .rd-row__val {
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

  .rd-row__track {
    position: relative;
    height: 7px;
    margin: 5px 0 4px;
    border-radius: 2px;
    background: var(--ds-track);
  }

  .rd-row__band {
    position: absolute;
    top: 0;
    bottom: 0;
    background: var(--ds-band);
    border-left: 1px solid var(--ds-line-2);
    border-right: 1px solid var(--ds-line-2);
  }

  .rd-row__fill {
    position: absolute;
    inset: 0 auto 0 0;
    border-radius: 2px;
    background: var(--ds-text-3);
    transition: width 0.25s ease;

    &.is-warn {
      background: var(--ds-warn);
    }
    &.is-danger {
      background: var(--ds-danger);
    }
  }

  .rd-row__limit {
    position: absolute;
    top: -3px;
    bottom: -3px;
    width: 1px;
    background: var(--ds-warn);
    opacity: 0.7;
  }

  .rd-row__foot {
    display: flex;
    justify-content: space-between;
    font-size: 9px;
    color: var(--ds-text-4);
    font-variant-numeric: tabular-nums;
  }
</style>
