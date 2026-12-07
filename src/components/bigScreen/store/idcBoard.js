import { computed, ref } from 'vue';
import { defineStore } from 'pinia';
import { HOURS, createSnapshot, formatDuration } from '../data/idcModel';

/**
 * 大屏唯一数据源
 * 页面挂载时 start()（推进时钟 + 追加事件），卸载时 stop()，避免定时器泄漏。
 */
export const useIdcStore = defineStore('idcBoard', () => {
  const snapshot = ref(createSnapshot());

  // 交互状态：选中的机柜、时间带上的回放时刻
  const selectedRackId = ref('A3');
  const selectedHour = ref(HOURS - 1);

  // 实时时钟：让“持续时长”真的在走
  const clock = ref(Date.now());
  // 实时追加的事件（与种子事件合并展示）
  const liveEvents = ref([]);

  let clockTimer = null;
  let eventTimer = null;
  let liveSeq = 0;

  const start = () => {
    stop();
    clockTimer = setInterval(() => {
      clock.value = Date.now();
    }, 1000);

    eventTimer = setInterval(() => {
      const pool = snapshot.value.liveEventPool;
      const item = pool[liveSeq % pool.length];
      const at = Date.now();
      liveEvents.value.unshift({
        id: `live-${liveSeq}`,
        level: item.level,
        tag: item.tag,
        text: item.text,
        at,
        time: new Date(at).toLocaleTimeString('zh-CN', { hour12: false }),
      });
      liveSeq += 1;
      if (liveEvents.value.length > 30) liveEvents.value.length = 30;
    }, 6000);
  };

  const stop = () => {
    if (clockTimer) clearInterval(clockTimer);
    if (eventTimer) clearInterval(eventTimer);
    clockTimer = null;
    eventTimer = null;
  };

  const selectRack = (id) => {
    selectedRackId.value = id;
  };

  const setHour = (index) => {
    selectedHour.value = Math.min(HOURS - 1, Math.max(0, index));
  };

  const backToLive = () => {
    selectedHour.value = HOURS - 1;
  };

  // ---------- 派生数据 ----------
  const racks = computed(() => snapshot.value.racks);
  const series = computed(() => snapshot.value.series);
  const health = computed(() => snapshot.value.health);

  const isLive = computed(() => selectedHour.value === HOURS - 1);
  const hourLabel = computed(() => snapshot.value.hourLabels[selectedHour.value]);

  const selectedRack = computed(
    () => snapshot.value.rackById[selectedRackId.value] || snapshot.value.racks[0],
  );

  // 告警队列：严重在前，未确认在前，再按发生时间倒序
  const alertRows = computed(() => {
    const weight = { critical: 0, warning: 1, info: 2 };
    return snapshot.value.alerts
      .map((a) => ({
        ...a,
        duration: formatDuration(clock.value - a.startedAt),
      }))
      .sort((a, b) => weight[a.level] - weight[b.level] || Number(a.ack) - Number(b.ack) || b.startedAt - a.startedAt);
  });

  // 负载排行：跟随回放时刻，取该小时的负载率
  const rankedRacks = computed(() =>
    snapshot.value.racks
      .map((r) => ({
        id: r.id,
        name: r.name,
        row: r.row,
        status: r.status,
        load: r.loadSeries[selectedHour.value],
      }))
      .sort((a, b) => b.load - a.load),
  );

  // 事件流：实时追加 + 种子事件，统一按时间倒序
  const events = computed(() =>
    [...liveEvents.value, ...snapshot.value.events].sort((a, b) => b.at - a.at),
  );

  // 温区热力带：8 个机柜列 × 24 小时，取该列两台机柜中更高的一台，
  // 冷通道热点由最差机柜决定，平均值会把问题抹平
  const heatRows = computed(() => {
    const rows = [];
    for (let col = 1; col <= 8; col += 1) {
      const pair = snapshot.value.racks.filter((r) => r.col === col);
      rows.push({
        col,
        label: `${col} 列`,
        values: Array.from({ length: HOURS }, (_, h) => {
          const list = pair.map((r) => r.tempSeries[h]).filter((v) => v != null);
          return list.length ? Math.max(...list) : null;
        }),
      });
    }
    return rows;
  });

  // 当前 PUE 与 24 小时均值对比，给时间带一个“是否偏离”的判断
  const pueAvg = computed(
    () => series.value.pue.reduce((a, b) => a + b, 0) / series.value.pue.length,
  );
  const pueNow = computed(() => series.value.pue[HOURS - 1]);
  const pueDelta = computed(() => pueNow.value - pueAvg.value);

  return {
    snapshot,
    racks,
    series,
    health,
    clock,
    isLive,
    hourLabel,
    selectedRackId,
    selectedRack,
    selectedHour,
    alertRows,
    rankedRacks,
    events,
    heatRows,
    pueNow,
    pueDelta,
    start,
    stop,
    selectRack,
    setHour,
    backToLive,
  };
});
