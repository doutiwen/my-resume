<template>
  <!-- 未进入低空模式时，只留一个入口胶囊 -->
  <button v-if="!visible" type="button" class="airspace-entry" @click="emit('enter')">
    <span class="pulse"></span>
    低空物流规划
  </button>

  <div v-else class="airspace-console">
    <div class="console-head">
      <div class="title">
        <b>低空物流网络</b>
        <span>规划级仿真 · 航路审批</span>
      </div>
      <span class="badge" :class="statusKey">{{ statusText }}</span>
      <button type="button" class="exit" @click="emit('exit')">返回城市</button>
    </div>

    <div v-if="network" class="metrics">
      <div><span>覆盖率</span><b>{{ percent(network.metrics.coverage) }}</b></div>
      <div><span>平均时效</span><b>{{ minutes(network.metrics.avgMinutes) }}</b></div>
      <div><span>P90</span><b>{{ minutes(network.metrics.p90Minutes) }}</b></div>
      <div><span>冲突</span><b>{{ network.metrics.conflictCount }}</b></div>
      <div><span>审批通过</span><b>{{ percent(network.metrics.passedRate) }}</b></div>
    </div>
    <div v-else class="metrics placeholder">正在生成低空网络…</div>

    <div class="legend">
      <span><i class="approved"></i>审批通过</span>
      <span><i class="warning"></i>告警</span>
      <span><i class="rejected"></i>驳回</span>
      <span><i class="station"></i>起降点</span>
      <span><i class="demand"></i>需求点</span>
      <span><i class="nofly"></i>禁飞区</span>
    </div>

    <!-- 方案槽：A/B 各存一份快照，后续调参不会覆盖已存方案 -->
    <div class="scenarios">
      <span class="scenario-title">方案</span>

      <div class="slot" :class="{ filled: scenarioA }">
        <b>A</b>
        <template v-if="scenarioA">
          <span class="slot-desc" :title="slotTitle(scenarioA)">{{ describeScenario(scenarioA) }}</span>
          <span class="slot-rate">{{ percent(scenarioA.metrics.coverage) }}</span>
          <button type="button" class="slot-clear" title="清空方案 A" @click="emit('clear-scenario', 'a')">
            ×
          </button>
        </template>
        <button
          v-else
          type="button"
          class="slot-save"
          :disabled="!network"
          @click="emit('save-scenario', 'a')"
        >
          保存当前
        </button>
      </div>

      <div class="slot" :class="{ filled: scenarioB }">
        <b>B</b>
        <template v-if="scenarioB">
          <span class="slot-desc" :title="slotTitle(scenarioB)">{{ describeScenario(scenarioB) }}</span>
          <span class="slot-rate">{{ percent(scenarioB.metrics.coverage) }}</span>
          <button type="button" class="slot-clear" title="清空方案 B" @click="emit('clear-scenario', 'b')">
            ×
          </button>
        </template>
        <button
          v-else
          type="button"
          class="slot-save"
          :disabled="!network"
          @click="emit('save-scenario', 'b')"
        >
          保存当前
        </button>
      </div>

      <div class="scenario-actions">
        <button
          type="button"
          :disabled="!scenarioA || !scenarioB"
          @click="emit('compare')"
        >
          对比 A/B
        </button>
        <button type="button" :disabled="!network" @click="emit('export-card')">导出方案卡</button>
        <button type="button" :disabled="!shareUrl" @click="copyLink">
          {{ copyState || '复制链接' }}
        </button>
      </div>
    </div>

    <div class="controls">
      <label>
        <span>起降点</span>
        <div class="chips">
          <button
            v-for="count in [2, 3, 4]"
            :key="count"
            type="button"
            :class="{ active: options.stationCount === count }"
            @click="setOption('stationCount', count)"
          >
            {{ count }}
          </button>
        </div>
      </label>

      <label>
        <span>离地高度</span>
        <div class="chips">
          <button
            v-for="height in [60, 90, 120]"
            :key="height"
            type="button"
            :class="{ active: options.layerAGL === height }"
            @click="setOption('layerAGL', height)"
          >
            {{ height }}m
          </button>
        </div>
      </label>

      <label>
        <span>需求点</span>
        <div class="chips">
          <button
            v-for="count in [16, 24, 32]"
            :key="count"
            type="button"
            :class="{ active: options.demandCount === count }"
            @click="setOption('demandCount', count)"
          >
            {{ count }}
          </button>
        </div>
      </label>

      <label>
        <span>仿真</span>
        <button
          type="button"
          class="sim"
          :class="{ on: simulating }"
          @click="emit('toggle-simulation')"
        >
          {{ simulating ? '运行中' : '已暂停' }}
        </button>
      </label>

      <button type="button" class="replan" :disabled="planning" @click="emit('replan')">
        {{ planning ? '规划中…' : '重新规划' }}
      </button>
    </div>

    <div class="layers">
      <button
        v-for="(label, key) in LAYER_LABELS"
        :key="key"
        type="button"
        :class="{ active: layers[key] }"
        @click="emit('toggle-layer', key)"
      >
        {{ label }}
      </button>
    </div>

    <details v-if="network" class="issues" :open="network.approval.issues.length > 0">
      <summary>
        审批问题 <b>{{ network.approval.issues.length }}</b>
        <span v-if="network.approval.issues.length === 0">全部航路符合规则</span>
      </summary>
      <ul v-if="network.approval.issues.length">
        <li
          v-for="(issue, index) in network.approval.issues.slice(0, 8)"
          :key="index"
          :class="[issue.level, 'clickable']"
          title="点击定位到相关航路"
          @click="emit('locate-issue', issue)"
        >
          <i>{{ issue.level === 'error' ? '驳回' : '告警' }}</i>
          <span>{{ issue.message }}</span>
        </li>
      </ul>
      <p class="note">
        禁飞区 {{ network.noFlyZones.length }} 处 · 安全间隔 {{ network.options.separation }}m ·
        规划耗时 {{ network.elapsedMs.toFixed(0) }}ms · 阈值与禁飞区为规划级示意
      </p>
    </details>
  </div>
</template>

<script setup>
  import { computed, ref, onBeforeUnmount } from 'vue';
  import { describeScenario } from '../common/analysis/scenario.js';

  const props = defineProps({
    visible: { type: Boolean, default: false },
    network: { type: Object, default: null },
    options: { type: Object, required: true },
    simulating: { type: Boolean, default: true },
    layers: { type: Object, required: true },
    planning: { type: Boolean, default: false },
    scenarioA: { type: Object, default: null },
    scenarioB: { type: Object, default: null },
    shareUrl: { type: String, default: '' },
  });

  const emit = defineEmits([
    'enter',
    'exit',
    'update-option',
    'toggle-simulation',
    'toggle-layer',
    'replan',
    'locate-issue',
    'save-scenario',
    'clear-scenario',
    'compare',
    'export-card',
  ]);

  const LAYER_LABELS = {
    routes: '航路',
    stations: '起降点',
    drones: '无人机',
    noFly: '禁飞区',
    demand: '需求点',
  };

  const statusKey = computed(() => {
    const status = props.network?.approval?.status;
    if (!status) return 'planning';
    if (status === 'rejected') return 'rejected';
    if (status === 'conditional') return 'conditional';
    return 'approved';
  });

  const statusText = computed(() => {
    if (!props.network) return '规划中';
    return {
      approved: '审批通过',
      conditional: '有条件通过',
      rejected: '审批驳回',
    }[statusKey.value];
  });

  function setOption(key, value) {
    emit('update-option', key, value);
  }

  /** 方案槽悬停详情：摘要只放最关键的几项，避免 title 过长 */
  function slotTitle(snapshot) {
    const metrics = snapshot.metrics;
    return `平均 ${minutes(metrics.avgMinutes)} · P90 ${minutes(
      metrics.p90Minutes
    )} · 冲突 ${metrics.conflictCount} · 通过率 ${percent(metrics.passedRate)}`;
  }

  // 剪贴板失败不弹错误框：按钮自己显示结果，避免打断规划流程
  const copyState = ref('');
  let copyTimer = null;

  async function copyLink() {
    if (!props.shareUrl) return;
    try {
      await navigator.clipboard.writeText(props.shareUrl);
      copyState.value = '已复制';
    } catch {
      copyState.value = '复制失败';
    }
    clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      copyState.value = '';
    }, 1600);
  }

  onBeforeUnmount(() => clearTimeout(copyTimer));

  const percent = (value) => `${Math.round((value || 0) * 100)}%`;
  const minutes = (value) => `${(value || 0).toFixed(1)} min`;
</script>

<style lang="scss" scoped>
  .airspace-entry {
    position: absolute;
    left: 50%;
    bottom: 18px;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 18px;
    border: 1px solid rgba(73, 215, 255, 0.35);
    border-radius: 999px;
    background: rgba(10, 20, 28, 0.88);
    backdrop-filter: blur(10px);
    color: #d9f4ff;
    font-size: 12px;
    letter-spacing: 0.4px;
    cursor: pointer;
    transform: translateX(-50%);
    transition:
      border-color 0.2s,
      background-color 0.2s;

    &:hover {
      border-color: rgba(73, 215, 255, 0.7);
      background: rgba(16, 32, 44, 0.95);
    }

    .pulse {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: #49d7ff;
      box-shadow: 0 0 8px rgba(73, 215, 255, 0.9);
    }
  }

  .airspace-console {
    position: absolute;
    right: 16px;
    bottom: 16px;
    width: min(680px, calc(100% - 32px));
    max-height: 46vh;
    overflow-y: auto;
    padding: 12px 14px;
    border: 1px solid rgba(73, 215, 255, 0.22);
    border-radius: 12px;
    background: rgba(10, 18, 26, 0.92);
    backdrop-filter: blur(10px);
    color: #e6edf3;
    font-size: 12px;
    line-height: 1.5;
    user-select: none;

    &::-webkit-scrollbar {
      width: 4px;
    }

    &::-webkit-scrollbar-thumb {
      border-radius: 2px;
      background: rgba(255, 255, 255, 0.18);
    }
  }

  .console-head {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-bottom: 10px;

    .title {
      display: flex;
      flex-direction: column;

      b {
        color: #fff;
        font-size: 13px;
        font-weight: 600;
        letter-spacing: 0.3px;
      }

      span {
        color: #6f8798;
        font-size: 10px;
      }
    }

    .badge {
      margin-left: auto;
      padding: 3px 9px;
      border-radius: 999px;
      font-size: 10px;
      font-weight: 500;

      &.approved {
        background: rgba(56, 196, 136, 0.16);
        color: #5ee2a0;
      }

      &.conditional {
        background: rgba(255, 200, 87, 0.16);
        color: #ffc857;
      }

      &.rejected {
        background: rgba(255, 93, 93, 0.16);
        color: #ff7b7b;
      }

      &.planning {
        background: rgba(255, 255, 255, 0.08);
        color: #9fb0bf;
      }
    }

    .exit {
      padding: 4px 10px;
      border: 1px solid rgba(255, 255, 255, 0.16);
      border-radius: 999px;
      background: transparent;
      color: #9fb0bf;
      font-size: 11px;
      cursor: pointer;

      &:hover {
        color: #fff;
        border-color: rgba(255, 255, 255, 0.34);
      }
    }
  }

  .metrics {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: 6px;
    margin-bottom: 10px;

    div {
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: 7px 9px;
      border-radius: 8px;
      background: rgba(255, 255, 255, 0.045);

      span {
        color: #7f95a5;
        font-size: 10px;
      }

      b {
        color: #eaf6ff;
        font-size: 14px;
        font-weight: 600;
        font-variant-numeric: tabular-nums;
      }
    }

    &.placeholder {
      display: block;
      padding: 14px;
      border-radius: 8px;
      background: rgba(255, 255, 255, 0.045);
      color: #7f95a5;
    }
  }

  .legend {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    margin: -2px 0 9px;
    color: #7f95a5;
    font-size: 10px;

    span {
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }

    i {
      width: 7px;
      height: 7px;
      border-radius: 2px;

      &.approved {
        background: #49d7ff;
      }

      &.warning {
        background: #ffc857;
      }

      &.rejected {
        background: #ff5d5d;
      }

      &.station {
        border-radius: 50%;
        background: #49d7ff;
      }

      &.demand {
        border-radius: 50%;
        background: #ffb347;
      }

      &.nofly {
        border-radius: 50%;
        background: #ff4d4f;
        opacity: 0.7;
      }
    }
  }

  .controls {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 14px;
    margin-bottom: 8px;
    label {
      display: flex;
      align-items: center;
      gap: 6px;

      > span {
        color: #7f95a5;
        font-size: 10px;
        white-space: nowrap;
      }
    }
  }

  .chips {
    display: flex;
    gap: 3px;

    button {
      min-width: 30px;
      padding: 3px 7px;
      border: 1px solid rgba(255, 255, 255, 0.12);
      border-radius: 999px;
      background: transparent;
      color: #9fb0bf;
      font-size: 10px;
      cursor: pointer;

      &.active {
        border-color: rgba(73, 215, 255, 0.6);
        background: rgba(73, 215, 255, 0.14);
        color: #bdeeff;
      }
    }
  }

  .scenarios {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    margin-bottom: 8px;

    > .scenario-title {
      color: #7f95a5;
      font-size: 10px;
      white-space: nowrap;
    }
  }

  .slot {
    display: flex;
    align-items: center;
    gap: 5px;
    min-width: 118px;
    padding: 2px 6px 2px 6px;
    border: 1px dashed rgba(255, 255, 255, 0.14);
    border-radius: 7px;
    background: rgba(255, 255, 255, 0.02);

    > b {
      display: flex;
      flex: 0 0 auto;
      align-items: center;
      justify-content: center;
      width: 15px;
      height: 15px;
      border-radius: 4px;
      background: rgba(255, 255, 255, 0.08);
      color: #9fb0bf;
      font-size: 9px;
    }

    &.filled {
      border-style: solid;
      border-color: rgba(73, 215, 255, 0.34);
      background: rgba(73, 215, 255, 0.08);

      > b {
        background: rgba(73, 215, 255, 0.22);
        color: #bdeeff;
      }
    }
  }

  .slot-desc {
    color: #cfdae4;
    font-size: 10px;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .slot-rate {
    color: #5ee2a0;
    font-size: 10px;
    font-variant-numeric: tabular-nums;
  }

  .slot-clear {
    margin-left: 1px;
    border: none;
    background: transparent;
    color: #6f8798;
    font-size: 13px;
    line-height: 1;
    cursor: pointer;

    &:hover {
      color: #ff8f8f;
    }
  }

  .slot-save {
    padding: 1px 3px;
    border: none;
    background: transparent;
    color: #6f8798;
    font-size: 10px;
    cursor: pointer;

    &:hover:not(:disabled) {
      color: #bdeeff;
    }

    &:disabled {
      opacity: 0.4;
      cursor: not-allowed;
    }
  }

  .scenario-actions {
    display: flex;
    gap: 5px;
    margin-left: auto;

    button {
      padding: 3px 9px;
      border: 1px solid rgba(255, 255, 255, 0.12);
      border-radius: 6px;
      background: transparent;
      color: #9fb0bf;
      font-size: 10px;
      cursor: pointer;

      &:hover:not(:disabled) {
        border-color: rgba(73, 215, 255, 0.45);
        color: #bdeeff;
      }

      &:disabled {
        opacity: 0.4;
        cursor: not-allowed;
      }
    }
  }

  .sim,
  .replan {
    padding: 4px 10px;
    border: 1px solid rgba(255, 255, 255, 0.14);
    border-radius: 999px;
    background: transparent;
    color: #9fb0bf;
    font-size: 10px;
    cursor: pointer;

    &.on {
      border-color: rgba(56, 196, 136, 0.45);
      color: #5ee2a0;
    }
  }

  .replan {
    margin-left: auto;
    border-color: rgba(73, 215, 255, 0.4);
    background: rgba(73, 215, 255, 0.12);
    color: #bdeeff;

    &:disabled {
      opacity: 0.5;
      cursor: wait;
    }
  }

  .layers {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    margin-bottom: 8px;

    button {
      padding: 3px 9px;
      border: 1px solid rgba(255, 255, 255, 0.1);
      border-radius: 6px;
      background: transparent;
      color: #667d8c;
      font-size: 10px;
      cursor: pointer;

      &.active {
        background: rgba(255, 255, 255, 0.08);
        color: #cfdae4;
      }
    }
  }

  .issues {
    border-top: 1px solid rgba(255, 255, 255, 0.08);
    padding-top: 7px;

    summary {
      color: #7f95a5;
      font-size: 11px;
      cursor: pointer;

      b {
        color: #eaf6ff;
      }

      span {
        margin-left: 8px;
        color: #5ee2a0;
      }
    }

    ul {
      margin: 7px 0 0;
      padding: 0;
      list-style: none;

      li {
        display: flex;
        gap: 7px;
        padding: 3px 0;
        color: #b7c7d3;
        font-size: 11px;

        i {
          flex: 0 0 auto;
          padding: 0 5px;
          border-radius: 3px;
          font-style: normal;
          font-size: 9px;
          line-height: 1.6;
        }

        &.error i {
          background: rgba(255, 93, 93, 0.16);
          color: #ff7b7b;
        }

        &.warning i {
          background: rgba(255, 200, 87, 0.16);
          color: #ffc857;
        }

        &.clickable {
          margin: 0 -5px;
          padding: 3px 5px;
          border-radius: 5px;
          cursor: pointer;

          &:hover {
            background: rgba(255, 255, 255, 0.06);
          }
        }
      }
    }

    .note {
      margin: 7px 0 0;
      color: #5f7484;
      font-size: 10px;
    }
  }

  @media (max-width: 900px) {
    .airspace-console {
      right: 8px;
      bottom: 8px;
      width: calc(100% - 16px);
      max-height: 52vh;
      padding: 10px;
    }

    .metrics {
      grid-template-columns: repeat(3, 1fr);
    }

    .replan {
      margin-left: 0;
    }
  }
</style>
