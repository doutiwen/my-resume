<template>
  <div class="measure-tool">
    <button
      type="button"
      :class="['trigger', active && 'is-active']"
      :style="style"
      @click="toggleMeasure"
    >
      <slot name="icon">
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
          <path
            d="M3 15.5 15.5 3l5.5 5.5L8.5 21z"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linejoin="round"
          />
          <path d="M7 12l2 2M10 9l2 2M13 6l2 2" stroke="currentColor" stroke-width="1.4" />
        </svg>
      </slot>
      <span class="trigger-name">{{ label }}</span>
    </button>

    <div v-if="active || results.length" class="panel">
      <header class="panel-head">
        <span class="panel-title">{{ label }}</span>
        <button type="button" class="text-btn" @click="clearAll">清除</button>
        <button type="button" class="close-btn" title="关闭" @click="close">×</button>
      </header>

      <div class="panel-body">
        <p v-if="!results.length" class="hint">
          {{ type === 'area' ? '在地图上连续点击绘制面，双击结束' : '在地图上连续点击绘制线，双击结束' }}
        </p>

        <div v-for="(item, index) in results" :key="index" class="result">
          <span class="result-index">{{ index + 1 }}</span>
          <span class="result-text">{{ item.text }}</span>
          <span v-if="item.detail" class="result-detail">{{ item.detail }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { LayerGroupType, LayerKind } from '../../kernel/index.js';
  import { ToolCode, createDrawTool } from '../Draw/index.js';
  import { measureGeometry } from './measureMath.js';

  defineOptions({ name: 'com-measure' });

  const MEASURE_LAYER_ID = 'measure:layer';

  const props = defineProps({
    /** 渲染内核实例 */
    kernel: { type: Object, default: null },
    /** distance：测距；area：测面 */
    type: { type: String, default: 'distance' },
    style: { type: Object, default: () => ({}) },
  });

  const emits = defineEmits(['complete', 'remove', 'cancel']);

  const active = ref(false);
  const results = ref([]);

  const label = computed(() => (props.type === 'area' ? '测面积' : '测距离'));

  let drawTool = null;

  /** 测量结果图层：绘制与结果共用一层，样式区分线与面 */
  function ensureLayer() {
    const kernel = props.kernel;
    if (!kernel) return;
    kernel.removeLayer(MEASURE_LAYER_ID);
    kernel.addLayer({
      id: MEASURE_LAYER_ID,
      kind: LayerKind.VECTOR,
      groupType: LayerGroupType.SKETCH,
      features: [],
      style: {
        fillColor: 'rgba(250, 204, 21, 0.18)',
        strokeColor: '#f59e0b',
        strokeWidth: 2,
        pointColor: '#f59e0b',
        pointRadius: 5,
      },
    });
  }

  function bindKernel(kernel) {
    drawTool?.destroy();
    drawTool = null;
    active.value = false;

    if (!kernel) return;
    ensureLayer();

    drawTool = createDrawTool({ kernel, layerId: MEASURE_LAYER_ID });
    drawTool.on('complete', (payload) => {
      if (!payload?.geometry) return;
      const result = measureGeometry(props.type, payload.geometry);
      results.value = [...results.value, result];
      emits('complete', result);
    });
  }

  watch(() => props.kernel, bindKernel, { immediate: true });

  function startDraw() {
    if (!drawTool) return;
    drawTool.activate(props.type === 'area' ? ToolCode.POLYGON : ToolCode.LINE);
    active.value = true;
  }

  function toggleMeasure() {
    if (active.value) {
      stopDraw();
      return;
    }
    startDraw();
  }

  function stopDraw() {
    drawTool?.deactivate();
    active.value = false;
  }

  function clearAll() {
    results.value = [];
    ensureLayer();
    emits('remove', null);
  }

  function close() {
    stopDraw();
    clearAll();
    emits('cancel');
  }

  /** 供父组件统一清理 */
  function onClear() {
    results.value = [];
    ensureLayer();
  }

  onBeforeUnmount(() => {
    drawTool?.destroy();
    drawTool = null;
  });

  defineExpose({ onClear, clearAll, close });
</script>

<style scoped>
  .measure-tool {
    position: relative;
  }

  .trigger {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    min-width: 52px;
    padding: 5px 8px;
    border: 1px solid transparent;
    border-radius: 6px;
    background: #f8fafc;
    font-size: 12px;
    color: #334155;
    cursor: pointer;
  }

  .trigger:hover {
    background: #f1f5f9;
  }

  .trigger.is-active {
    border-color: #f59e0b;
    background: #fffbeb;
    color: #b45309;
    font-weight: 600;
  }

  .panel {
    position: absolute;
    top: 34px;
    left: 0;
    z-index: 20;
    width: 216px;
    border-radius: 10px;
    background: #ffffff;
    box-shadow: 0 8px 28px rgba(15, 23, 42, 0.18);
  }

  .panel-head {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 10px;
    background: #f5f6f7;
    border-radius: 10px 10px 0 0;
  }

  .panel-title {
    flex: 1 1 auto;
    font-size: 12px;
    font-weight: 600;
    color: #0f172a;
  }

  .text-btn,
  .close-btn {
    padding: 0;
    border: none;
    background: transparent;
    cursor: pointer;
  }

  .text-btn {
    font-size: 11px;
    color: #b45309;
  }

  .close-btn {
    font-size: 14px;
    line-height: 1;
    color: #94a3b8;
  }

  .panel-body {
    padding: 10px;
    max-height: 220px;
    overflow-y: auto;
  }

  .hint {
    margin: 0;
    font-size: 11px;
    line-height: 18px;
    color: #94a3b8;
  }

  .result {
    display: flex;
    align-items: baseline;
    gap: 6px;
    padding: 4px 0;
    font-size: 12px;
    color: #0f172a;
  }

  .result + .result {
    border-top: 1px solid #f1f5f9;
  }

  .result-index {
    flex: 0 0 auto;
    color: #94a3b8;
    font-variant-numeric: tabular-nums;
  }

  .result-text {
    flex: 1 1 auto;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .result-detail {
    flex: 0 0 auto;
    font-size: 11px;
    color: #94a3b8;
  }
</style>
