/**
 * 数据中心运维大屏 · 确定性数据模型
 *
 * 设计约定：
 * 1. 全屏只有一份数据（snapshot），7 个区块都从这里切片，保证同一时刻的口径一致；
 * 2. 随机数来自固定 seed 的 mulberry32，刷新页面数值不变，只有“时刻”在推进；
 * 3. 温度/负载/功耗之间保持物理关系（功耗 = 额定 × 负载率，PUE = 总功耗 / IT 功耗），
 *    颜色由阈值推导，不靠人工指定。
 */

export const HOURS = 24;
const SEED = 20260817;

// 机房供电与冷量供给能力，用于计算“余量”类指标
const SUPPLY_CAPACITY = 200; // kW
const COOLING_CAPACITY = 106; // kW，2 台 53kW 精密空调 N+1
const HEAT_RATIO = 1.015; // 机柜热负荷 = IT 功耗 × 机柜热比

// ---------- 基础工具 ----------

// mulberry32：轻量确定性伪随机，同一 seed 永远得到同一序列
const createRng = (seed) => {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let x = t;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
};

const round = (v, d = 1) => Math.round(v * 10 ** d) / 10 ** d;
const pad2 = (n) => String(n).padStart(2, '0');

// 负载日曲线：凌晨 5 点最低，17 点最高
const dayWave = (h) => 0.5 - 0.5 * Math.cos(((h - 5) / 24) * Math.PI * 2);

// 制冷支路 3# 故障：最后 7 小时温升逐渐放大（h=17 起，h=23 达到 1）
const faultRamp = (h) => {
  const raw = (h - (HOURS - 7)) / 6;
  if (raw <= 0) return 0;
  const t = Math.min(1, raw);
  return t * t;
};

// 分位数：用于详情面板的 P10~P90 参考区间
export const percentile = (values, p) => {
  const arr = values.filter((v) => v != null).sort((a, b) => a - b);
  if (!arr.length) return null;
  const idx = (arr.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return round(arr[lo] + (arr[hi] - arr[lo]) * (idx - lo), 1);
};

// 持续时间格式：mm:ss，超过 1 小时补小时位
export const formatDuration = (ms) => {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${pad2(h)}:${pad2(m)}:${pad2(s)}` : `${pad2(m)}:${pad2(s)}`;
};

// ---------- 机柜基础属性（固定表，不做随机分配） ----------
// 2 排 × 8 列，机柜 600×1200×2000mm，冷通道 1200mm
const RACK_BASE = [
  { id: 'A1', name: 'C-01', row: 'A', col: 1, kind: '计算', capacity: 8, baseLoad: 62, baseTemp: 23.4 },
  { id: 'A2', name: 'C-02', row: 'A', col: 2, kind: '计算', capacity: 8, baseLoad: 68, baseTemp: 23.9 },
  { id: 'A3', name: 'C-03', row: 'A', col: 3, kind: '计算', capacity: 8, baseLoad: 71, baseTemp: 24.6, fault: 'cooling' },
  { id: 'A4', name: 'C-04', row: 'A', col: 4, kind: '计算', capacity: 8, baseLoad: 66, baseTemp: 24.1 },
  { id: 'A5', name: 'S-01', row: 'A', col: 5, kind: '存储', capacity: 6.4, baseLoad: 58, baseTemp: 22.8 },
  { id: 'A6', name: 'S-02', row: 'A', col: 6, kind: '存储', capacity: 6.4, baseLoad: 61, baseTemp: 23.2 },
  { id: 'A7', name: 'S-03', row: 'A', col: 7, kind: '存储', capacity: 6.4, baseLoad: 55, baseTemp: 22.5 },
  { id: 'A8', name: 'N-01', row: 'A', col: 8, kind: '网络', capacity: 4.8, baseLoad: 48, baseTemp: 22.9 },
  { id: 'B1', name: 'G-01', row: 'B', col: 1, kind: 'GPU', capacity: 12, baseLoad: 74, baseTemp: 24.3 },
  { id: 'B2', name: 'G-02', row: 'B', col: 2, kind: 'GPU', capacity: 12, baseLoad: 77, baseTemp: 24.8 },
  { id: 'B3', name: 'G-03', row: 'B', col: 3, kind: 'GPU', capacity: 12, baseLoad: 72, baseTemp: 24.5 },
  { id: 'B4', name: 'G-04', row: 'B', col: 4, kind: 'GPU', capacity: 12, baseLoad: 69, baseTemp: 24.0 },
  { id: 'B5', name: 'C-05', row: 'B', col: 5, kind: '计算', capacity: 8, baseLoad: 86, baseTemp: 25.4 },
  { id: 'B6', name: 'C-06', row: 'B', col: 6, kind: '计算', capacity: 8, baseLoad: 64, baseTemp: 23.7 },
  { id: 'B7', name: 'S-04', row: 'B', col: 7, kind: '存储', capacity: 6.4, baseLoad: 0, baseTemp: null, status: 'offline' },
  { id: 'B8', name: 'N-02', row: 'B', col: 8, kind: '网络', capacity: 4.8, baseLoad: 52, baseTemp: 23.0 },
];

// 需要人工指定的状态（其余由阈值自动推导）
const STATUS_OVERRIDE = { A3: 'critical', A6: 'warning', B5: 'warning', B7: 'offline' };

// ---------- 告警与事件种子 ----------
// minAgo 为“距今多少分钟”，配合实时时钟换算成时钟点与持续时长
const ALERT_SEEDS = [
  {
    key: 'a3-temp',
    rackId: 'A3',
    level: 'critical',
    tag: '温度',
    minAgo: 1.2,
    ack: false,
    desc: ({ temp }) => `冷通道进风温度 ${temp}℃ 超过一级阈值 30℃`,
  },
  {
    key: 'a3-cool',
    rackId: 'A3',
    level: 'warning',
    tag: '制冷',
    minAgo: 6.5,
    ack: false,
    desc: () => '制冷支路 3# 压差 10Pa 低于下限 12Pa',
  },
  {
    key: 'b2-trend',
    rackId: 'B2',
    level: 'warning',
    tag: '温度',
    minAgo: 9,
    ack: false,
    desc: () => '出风温度 15 分钟内上升 3.2℃，疑似局部热点',
  },
  {
    key: 'b5-load',
    rackId: 'B5',
    level: 'warning',
    tag: '负载',
    minAgo: 14,
    ack: true,
    desc: ({ load }) => `机柜负载率 ${load}% 超过 80% 警戒线`,
  },
  {
    key: 'a6-psu',
    rackId: 'A6',
    level: 'warning',
    tag: '配电',
    minAgo: 22,
    ack: true,
    desc: () => '电源模块冗余降级 N+1 → N，剩余 PSU 承压',
  },
  {
    key: 'b7-maint',
    rackId: 'B7',
    level: 'info',
    tag: '变更',
    minAgo: 46,
    ack: true,
    desc: () => '计划内维护：磁盘扩容中，业务已迁移',
  },
  {
    key: 'a1-patrol',
    rackId: 'A1',
    level: 'info',
    tag: '巡检',
    minAgo: 63,
    ack: true,
    desc: () => 'A 列例行巡检完成，未发现异常',
  },
  {
    key: 'b3-temp',
    rackId: 'B3',
    level: 'info',
    tag: '温度',
    minAgo: 78,
    ack: true,
    desc: ({ temp }) => `进风温度回落至 ${temp}℃，根因待复盘`,
  },
  {
    key: 'a2-batch',
    rackId: 'A2',
    level: 'info',
    tag: '负载',
    minAgo: 95,
    ack: true,
    desc: () => '夜间批处理任务结束，负载回落至基线',
  },
  {
    key: 'b1-fan',
    rackId: 'B1',
    level: 'warning',
    tag: '散热',
    minAgo: 112,
    ack: true,
    desc: () => '风扇转速 78%，接近上限 85%',
  },
  {
    key: 'a8-patrol',
    rackId: 'A8',
    level: 'info',
    tag: '巡检',
    minAgo: 132,
    ack: true,
    desc: () => '核心交换机端口误包率 0.01%，无需处理',
  },
  {
    key: 'b8-net',
    rackId: 'B8',
    level: 'info',
    tag: '网络',
    minAgo: 150,
    ack: true,
    desc: () => '上联链路切换演练完成，回切正常',
  },
];

const EVENT_SEEDS = [
  { level: 'critical', tag: '告警', minAgo: 1.2, text: 'A3 进风温度越过 30℃ 一级阈值' },
  { level: 'action', tag: '处置', minAgo: 2.6, text: '联动策略触发：A3 风扇转速提升至 92%' },
  { level: 'warning', tag: '告警', minAgo: 6.5, text: '制冷支路 3# 压差 10Pa，低于下限' },
  { level: 'action', tag: '处置', minAgo: 7.4, text: '工单 WO-20260817-014 已派发至制冷班组' },
  { level: 'warning', tag: '告警', minAgo: 9, text: 'B2 出风温度 15 分钟内上升 3.2℃' },
  { level: 'system', tag: '系统', minAgo: 11.8, text: 'PUE 优化策略生效，冷机出水温度上调 0.4℃' },
  { level: 'action', tag: '处置', minAgo: 14, text: 'B5 负载 86%，已限制新任务调度' },
  { level: 'system', tag: '系统', minAgo: 18.5, text: 'UPS-B 电池组自检通过，内阻正常' },
  { level: 'warning', tag: '告警', minAgo: 22, text: 'A6 电源模块冗余降级 N+1 → N' },
  { level: 'system', tag: '系统', minAgo: 27.3, text: '列间空调 2# 回风温度回调至 26.5℃' },
  { level: 'action', tag: '处置', minAgo: 33, text: 'A6 备件已出库，预计 40 分钟内到场' },
  { level: 'system', tag: '系统', minAgo: 38.6, text: 'B 列网络链路切换演练完成' },
  { level: 'action', tag: '处置', minAgo: 46, text: 'B7 进入计划内维护窗口' },
  { level: 'system', tag: '系统', minAgo: 52.2, text: '冷通道密闭性检测：泄漏率 1.8%，合格' },
  { level: 'action', tag: '处置', minAgo: 63, text: 'A 列巡检完成，共 8 台机柜无异常' },
];

// 实时追加事件池：内容固定，按顺序循环，避免“随机跳动”
const LIVE_EVENT_POOL = [
  { level: 'system', tag: '系统', text: '采集网关心跳正常，采样周期 5s' },
  { level: 'action', tag: '处置', text: '值班工程师刷新 A3 温度曲线，确认温升趋势' },
  { level: 'system', tag: '系统', text: '冷量分配策略微调：A 列 +3%，B 列 -3%' },
  { level: 'action', tag: '处置', text: 'B5 已执行 2 个低优先级任务迁移' },
  { level: 'system', tag: '系统', text: '机柜电量计量表数据对齐完成' },
  { level: 'action', tag: '处置', text: '制冷班组反馈：3# 支路阀门开度已调至 78%' },
];

/**
 * 生成一份完整快照
 * @param {number} seed 随机种子，固定后数据可复现
 */
export function createSnapshot(seed = SEED) {
  const rng = createRng(seed);
  const nowMs = Date.now();
  const now = new Date(nowMs);
  const endHour = now.getHours();

  // 时间轴：以“当前小时”为最后一格，往前推 24 小时
  const hourLabels = Array.from({ length: HOURS }, (_, i) => `${pad2((endHour - HOURS + 1 + i + 48) % 24)}:00`);
  const hourTimes = Array.from({ length: HOURS }, (_, i) => {
    const d = new Date(nowMs);
    d.setHours(endHour - HOURS + 1 + i, 0, 0, 0);
    return d.getTime();
  });

  // 每个机柜每小时的噪声先一次性生成，保证后续任何区块取到的都是同一组数
  const noise = RACK_BASE.map(() => Array.from({ length: HOURS }, () => rng()));

  const tempAt = (rack, i, h) => {
    if (rack.status === 'offline') return null;
    let t = rack.baseTemp + (dayWave(h) - 0.5) * 1.6 + (noise[i][h] - 0.5) * 0.6;
    if (rack.fault === 'cooling') t += faultRamp(h) * 5.8;
    return round(t, 1);
  };

  const loadAt = (rack, i, h) => {
    if (rack.status === 'offline') return 0;
    return round(rack.baseLoad + (dayWave(h) - 0.5) * 12 + (noise[i][h] - 0.5) * 3.5, 1);
  };

  // ---------- 机柜 ----------
  const racks = RACK_BASE.map((base, i) => {
    const tempSeries = Array.from({ length: HOURS }, (_, h) => tempAt(base, i, h));
    const loadSeries = Array.from({ length: HOURS }, (_, h) => loadAt(base, i, h));
    const powerSeries = loadSeries.map((l) => round((base.capacity * l) / 100, 2));
    const temp = tempSeries[HOURS - 1];
    const load = loadSeries[HOURS - 1];
    const power = powerSeries[HOURS - 1];

    // 状态优先级：人工指定 > 温度超限 > 负载超限 > 正常
    let status = 'normal';
    if (temp != null && temp >= 30) status = 'critical';
    else if (load >= 90) status = 'critical';
    else if (temp != null && temp >= 27) status = 'warning';
    else if (load >= 80) status = 'warning';

    return {
      ...base,
      status: STATUS_OVERRIDE[base.id] || status,
      temp,
      load,
      power,
      tempSeries,
      loadSeries,
      powerSeries,
      tempP10: percentile(tempSeries, 0.1),
      tempP90: percentile(tempSeries, 0.9),
      loadP10: percentile(loadSeries, 0.1),
      loadP90: percentile(loadSeries, 0.9),
      powerP10: percentile(powerSeries, 0.1),
      powerP90: percentile(powerSeries, 0.9),
    };
  });

  const rackById = Object.fromEntries(racks.map((r) => [r.id, r]));

  // ---------- IT 功耗 / PUE / 机房总功耗（逐小时） ----------
  const itPower = Array.from({ length: HOURS }, (_, h) =>
    round(racks.reduce((sum, r) => sum + r.powerSeries[h], 0), 2),
  );

  // PUE：负载越低、夜间余量越大，PUE 越高；故障期间轻微上升
  const pue = Array.from({ length: HOURS }, (_, h) =>
    round(1.315 + 0.07 * (1 - dayWave(h)) + (noise[0][h] - 0.5) * 0.02 + faultRamp(h) * 0.02, 2),
  );

  const power = Array.from({ length: HOURS }, (_, h) => round(itPower[h] * pue[h], 1));

  // ---------- 机房级序列 ----------
  const tempAvg = Array.from({ length: HOURS }, (_, h) => {
    const list = racks.map((r) => r.tempSeries[h]).filter((v) => v != null);
    return round(list.reduce((a, b) => a + b, 0) / list.length, 1);
  });

  const loadAvg = Array.from({ length: HOURS }, (_, h) => {
    const online = racks.filter((r) => r.status !== 'offline');
    const cap = online.reduce((sum, r) => sum + r.capacity, 0);
    return round((itPower[h] / cap) * 100, 1);
  });

  const humidity = Array.from({ length: HOURS }, (_, h) => round(48 - dayWave(h) * 7 + (noise[1][h] - 0.5) * 1.6, 1));

  // ---------- 告警 ----------
  const alerts = ALERT_SEEDS.map((s) => {
    const rack = rackById[s.rackId];
    const startedAt = nowMs - s.minAgo * 60 * 1000;
    return {
      id: s.key,
      rackId: s.rackId,
      rackName: rack.name,
      level: s.level,
      tag: s.tag,
      ack: s.ack,
      startedAt,
      time: `${pad2(new Date(startedAt).getHours())}:${pad2(new Date(startedAt).getMinutes())}`,
      desc: s.desc({ temp: rack.temp, load: rack.load }),
    };
  });

  // 活动告警数（未确认）写入逐小时序列，最后一格必须与当前告警一致
  const activeNow = alerts.filter((a) => !a.ack).length;
  const activeAlertsSeries = Array.from({ length: HOURS }, (_, h) =>
    h === HOURS - 1 ? activeNow : Math.max(0, Math.round(activeNow + (noise[2][h] - 0.5) * 4)),
  );

  // ---------- 事件流 ----------
  const events = EVENT_SEEDS.map((s, i) => {
    const at = nowMs - s.minAgo * 60 * 1000;
    return {
      id: `evt-${i}`,
      level: s.level,
      tag: s.tag,
      text: s.text,
      at,
      time: `${pad2(new Date(at).getHours())}:${pad2(new Date(at).getMinutes())}:${pad2(new Date(at).getSeconds())}`,
    };
  });

  // ---------- 健康度 ----------
  const count = (level) => alerts.filter((a) => a.level === level).length;
  const offlineCount = racks.filter((r) => r.status === 'offline').length;
  const score = Math.max(
    40,
    Math.round(100 - count('critical') * 12 - count('warning') * 3 - offlineCount * 2),
  );
  const grade = score >= 95 ? '健康' : score >= 85 ? '良好' : score >= 70 ? '关注' : '风险';

  // 三个关键指标：都按“实际 / 目标 / 下限”三线表达，值高为优
  const capacityMargin = round((1 - power[HOURS - 1] / SUPPLY_CAPACITY) * 100, 1);
  const coolingMargin = round((1 - (itPower[HOURS - 1] * HEAT_RATIO) / COOLING_CAPACITY) * 100, 1);

  const metricStatus = (value, target, floor) => (value < floor ? 'danger' : value < target ? 'warning' : 'normal');

  const metrics = [
    {
      key: 'availability',
      name: '可用性',
      unit: '%',
      decimals: 3,
      min: 99.8,
      max: 100,
      value: 99.982,
      target: 99.95,
      floor: 99.9,
      note: '近 30 天',
      status: 'normal',
    },
    {
      key: 'capacity',
      name: '供电余量',
      unit: '%',
      decimals: 1,
      min: 0,
      max: 60,
      value: capacityMargin,
      target: 25,
      floor: 10,
      note: `已用 ${power[HOURS - 1]} kW`,
      status: metricStatus(capacityMargin, 25, 10),
    },
    {
      key: 'cooling',
      name: '冷量余量',
      unit: '%',
      decimals: 1,
      min: 0,
      max: 60,
      value: coolingMargin,
      target: 30,
      floor: 12,
      note: `热负荷 ${round(itPower[HOURS - 1] * HEAT_RATIO, 1)} kW`,
      status: metricStatus(coolingMargin, 30, 12),
    },
  ];

  return {
    generatedAt: nowMs,
    hourLabels,
    hourTimes,
    currentHourIndex: HOURS - 1,
    racks,
    rackById,
    alerts,
    events,
    series: {
      hourLabels,
      pue,
      power,
      itPower,
      temp: tempAvg,
      load: loadAvg,
      humidity,
      activeAlerts: activeAlertsSeries,
    },
    health: {
      score,
      grade,
      metrics,
      availability: 99.982,
      offlineCount,
      onlineCount: racks.length - offlineCount,
      criticalCount: count('critical'),
      warningCount: count('warning'),
      activeCount: activeNow,
    },
    pue: pue[HOURS - 1],
    facilityPower: power[HOURS - 1],
    itPower: itPower[HOURS - 1],
    liveEventPool: LIVE_EVENT_POOL,
  };
}
