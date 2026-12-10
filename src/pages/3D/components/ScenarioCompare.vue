<template>
  <div class="compare-mask" @click.self="emit('close')">
    <div class="compare-panel">
      <div class="head">
        <div class="titles">
          <b>方案对比</b>
          <span>同城市、同需求口径下才可直接横比</span>
        </div>
        <button type="button" class="close" @click="emit('close')">×</button>
      </div>

      <div v-if="result" class="warnings">
        <p v-for="(warning, index) in result.warnings" :key="index" :class="warning.level">
          <i>{{ warning.level === 'error' ? '不可比' : '提示' }}</i>
          <span><b>{{ warning.title }}</b>{{ warning.message }}</span>
        </p>
      </div>

      <div v-if="result" class="table">
        <div class="row header">
          <span>指标</span>
          <span class="side">
            <b>A</b>
            <em>{{ describeScenario(scenarioA) }}</em>
            <i class="status" :class="statusKey(scenarioA)">{{ statusText(scenarioA) }}</i>
          </span>
          <span class="side">
            <b>B</b>
            <em>{{ describeScenario(scenarioB) }}</em>
            <i class="status" :class="statusKey(scenarioB)">{{ statusText(scenarioB) }}</i>
          </span>
          <span>差值</span>
          <span>结论</span>
        </div>

        <div
          v-for="row in result.rows"
          :key="row.key"
          class="row"
          :class="{ decided: row.better }"
        >
          <span class="label">{{ row.label }}</span>
          <span class="value" :class="{ better: row.better === 'a' }">
            {{ formatScenarioValue(row.format, row.a) }}
          </span>
          <span class="value" :class="{ better: row.better === 'b' }">
            {{ formatScenarioValue(row.format, row.b) }}
          </span>
          <span class="delta" :class="row.better">
            {{ formatScenarioDelta(row.format, row.delta) }}
          </span>
          <span class="verdict">
            <i v-if="row.better">{{ row.better === 'a' ? 'A' : 'B' }} 更优</i>
            <i v-else class="flat">持平</i>
          </span>
        </div>
      </div>

      <p class="footnote">
        覆盖率按需求权重统计，时效为规划级估算（巡航 + 升降 + 装卸）；P90 为按权重累计到 90% 的时效。
        差值列中「pt」为百分点，不是相对变化。
      </p>
    </div>
  </div>
</template>

<script setup>
  import { computed } from 'vue';
  import {
    compareScenarios,
    describeScenario,
    formatScenarioValue,
    formatScenarioDelta,
    SCENARIO_STATUS_LABEL,
  } from '../common/analysis/scenario.js';

  const props = defineProps({
    scenarioA: { type: Object, default: null },
    scenarioB: { type: Object, default: null },
  });

  const emit = defineEmits(['close']);

  const result = computed(() => compareScenarios(props.scenarioA, props.scenarioB));

  function statusKey(snapshot) {
    return snapshot?.approval?.status || 'planning';
  }

  function statusText(snapshot) {
    return SCENARIO_STATUS_LABEL[snapshot?.approval?.status] || '—';
  }
</script>

<style lang="scss" scoped>
  .compare-mask {
    position: fixed;
    inset: 0;
    z-index: 60;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
    background: rgba(4, 8, 12, 0.62);
    backdrop-filter: blur(4px);
  }

  .compare-panel {
    width: min(780px, 100%);
    max-height: 84vh;
    overflow-y: auto;
    padding: 16px 18px 14px;
    border: 1px solid rgba(73, 215, 255, 0.22);
    border-radius: 14px;
    background: rgba(10, 18, 26, 0.97);
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.5);
    color: #e6edf3;
    font-size: 12px;
    user-select: none;

    &::-webkit-scrollbar {
      width: 4px;
    }

    &::-webkit-scrollbar-thumb {
      border-radius: 2px;
      background: rgba(255, 255, 255, 0.18);
    }
  }

  .head {
    display: flex;
    align-items: flex-start;
    margin-bottom: 12px;

    .titles {
      display: flex;
      flex-direction: column;

      b {
        color: #fff;
        font-size: 15px;
        letter-spacing: 0.4px;
      }

      span {
        margin-top: 2px;
        color: #6f8798;
        font-size: 10px;
      }
    }

    .close {
      margin-left: auto;
      border: none;
      background: transparent;
      color: #9fb0bf;
      font-size: 18px;
      line-height: 1;
      cursor: pointer;

      &:hover {
        color: #fff;
      }
    }
  }

  .warnings {
    margin-bottom: 10px;

    p {
      display: flex;
      gap: 8px;
      margin: 0 0 6px;
      padding: 7px 9px;
      border-radius: 8px;
      font-size: 11px;
      line-height: 1.55;

      i {
        flex: 0 0 auto;
        align-self: flex-start;
        padding: 0 5px;
        border-radius: 3px;
        font-style: normal;
        font-size: 9px;
        line-height: 1.7;
      }

      b {
        margin-right: 5px;
      }

      &.error {
        background: rgba(255, 93, 93, 0.1);
        color: #ffb4b4;

        i {
          background: rgba(255, 93, 93, 0.2);
          color: #ff7b7b;
        }
      }

      &.info {
        background: rgba(255, 255, 255, 0.04);
        color: #9fb0bf;

        i {
          background: rgba(255, 255, 255, 0.09);
          color: #b7c7d3;
        }
      }
    }
  }

  .table {
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 10px;
    overflow: hidden;
  }

  .row {
    display: grid;
    grid-template-columns: 108px 1fr 1fr 84px 62px;
    gap: 8px;
    align-items: center;
    padding: 8px 12px;
    border-top: 1px solid rgba(255, 255, 255, 0.055);

    &.header {
      border-top: none;
      padding: 10px 12px;
      background: rgba(255, 255, 255, 0.035);
      color: #7f95a5;
      font-size: 10px;
    }

    .label {
      color: #9fb0bf;
    }

    .side {
      display: flex;
      flex-direction: column;
      gap: 2px;

      b {
        color: #eaf6ff;
        font-size: 12px;
      }

      em {
        color: #6f8798;
        font-size: 10px;
        font-style: normal;
      }

      .status {
        align-self: flex-start;
        margin-top: 2px;
        padding: 1px 6px;
        border-radius: 999px;
        font-size: 9px;
        font-style: normal;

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
    }

    .value {
      color: #dbe7f0;
      font-size: 13px;
      font-variant-numeric: tabular-nums;

      &.better {
        color: #5ee2a0;
        font-weight: 600;
      }
    }

    .delta {
      color: #6f8798;
      font-size: 11px;
      font-variant-numeric: tabular-nums;

      &.a,
      &.b {
        color: #8fa4b3;
      }
    }

    .verdict i {
      display: inline-block;
      padding: 2px 7px;
      border-radius: 999px;
      background: rgba(56, 196, 136, 0.14);
      color: #5ee2a0;
      font-size: 9px;
      font-style: normal;

      &.flat {
        background: rgba(255, 255, 255, 0.06);
        color: #7f95a5;
      }
    }
  }

  .footnote {
    margin: 10px 0 0;
    color: #5f7484;
    font-size: 10px;
    line-height: 1.6;
  }

  @media (max-width: 720px) {
    .row {
      // 窄屏保留"结论"列：能不能看出谁更优，比参数摘要重要
      grid-template-columns: 66px 1fr 1fr 54px 44px;
      gap: 4px;
      padding: 8px;

      .side em {
        display: none;
      }

      .side .status {
        padding: 0 4px;
        font-size: 8px;
      }

      .value {
        font-size: 12px;
      }

      .delta {
        font-size: 10px;
      }

      .verdict i {
        padding: 2px 4px;
        font-size: 8px;
      }
    }

    .row.header {
      padding: 8px;
    }
  }
</style>
