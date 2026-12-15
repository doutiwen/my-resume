<template>
  <div class="measure-tool">
    <button
      type="button"
      :class="['trigger', active && 'is-active']"
      :style="style"
      :title="active ? '结束测量' : `开始${label}`"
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

    <!-- 面板收起后，结果计数保留为可点击的小角标，避免重新进入绘制才能看结果 -->
    <button
      v-if="results.length && !panelVisible"
      type="button"
      class="trigger-count"
      :title="`查看${label}结果`"
      :aria-label="`查看${label}结果（${results.length} 条）`"
      @click="openPanel"
    >
      {{ results.length }}
    </button>

    <div v-if="panelVisible" class="panel" role="dialog" :aria-label="label">
      <header class="panel-head">
        <span class="panel-title">{{ label }}</span>
        <button v-if="active" type="button" class="text-btn" @click="stopDraw">结束</button>
        <button type="button" class="text-btn" @click="clearAll">清除</button>
        <button
          type="button"
          class="close-btn"
          title="收起（保留测量结果）"
          aria-label="收起测量面板"
          @click="close"
        >
          ×
        </button>
      </header>

      <div class="panel-body">
        <p v-if="!results.length" class="hint">
          {{
            type === 'area'
              ? '单击加点，双击完成本次；右键完成并退出，Esc 放弃本次'
              : '单击加点，双击完成本次；右键完成并退出，Esc 放弃本次'
          }}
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
  import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import { LayerGroupType, LayerKind } from '../../kernel/index.js';
  import { ToolCode, createDrawTool } from '../Draw/index.js';
  import { activateTool, releaseTool } from '../../toolRegistry.js';
  import { claimPanel, releasePanel } from '../../panelRegistry.js';
  import { measureGeometry } from './measureMath.js';

  defineOptions({ name: 'com-measure' });

  const props = defineProps({
    /** 渲染内核实例 */
    kernel: { type: Object, default: null },
    /** distance：测距；area：测面 */
    type: { type: String, default: 'distance' },
    style: { type: Object, default: () => ({}) },
  });

  /** 测距与测面各用一层，避免清除时互相抹掉对方的几何 */
  const MEASURE_LAYER_ID = `measure:${props.type}`;

  const emits = defineEmits(['complete', 'remove', 'cancel']);

  const active = ref(false);
  const results = ref([]);
  /** 面板是否展开：与 active 解耦，被其他浮层顶掉时只收起面板、保留结果 */
  const panelVisible = ref(false);

  const label = computed(() => (props.type === 'area' ? '测面积' : '测距离'));

  let drawTool = null;
  let offContextMenu = null;

  /** 测量结果图层：绘制与结果共用一层，样式区分线与面 */
  function ensureLayer() {
    const kernel = props.kernel;
    if (!kernel) return;

    // 保留已量算的几何：投影切换重建内核后可以原样重绘
    const features = results.value
      .filter((item) => item.geometry)
      .map((item, index) => ({
        id: `measure-${props.type}-${index}`,
        geometry: item.geometry,
        properties: {},
      }));

    kernel.removeLayer(MEASURE_LAYER_ID);
    kernel.addLayer({
      id: MEASURE_LAYER_ID,
      kind: LayerKind.VECTOR,
      groupType: LayerGroupType.SKETCH,
      features,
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
    offContextMenu?.();
    offContextMenu = null;
    releaseTool(MEASURE_LAYER_ID);
    drawTool?.destroy();
    drawTool = null;
    active.value = false;

    if (!kernel) return;
    ensureLayer();

    drawTool = createDrawTool({ kernel, layerId: MEASURE_LAYER_ID });
    drawTool.on('complete', (payload) => {
      if (!payload?.geometry) return;
      const result = measureGeometry(props.type, payload.geometry);
      // 连几何一起存下来，投影切换后可重绘
      results.value = [...results.value, { ...result, geometry: payload.geometry }];
      emits('complete', result);
    });
    offContextMenu = kernel.on('contextmenu', onContextMenu);
  }

  watch(() => props.kernel, bindKernel, { immediate: true });

  function startDraw() {
    if (!drawTool) return;
    // 与草图绘制、标注互斥，避免一次点击同时落到两边
    activateTool(MEASURE_LAYER_ID, stopDraw);
    claimPanel(MEASURE_LAYER_ID, hidePanel);
    panelVisible.value = true;
    drawTool.activate(props.type === 'area' ? ToolCode.POLYGON : ToolCode.LINE);
    active.value = true;
    props.kernel?.setCursor?.('crosshair');
  }

  function toggleMeasure() {
    if (active.value) {
      stopDraw();
      return;
    }
    startDraw();
  }

  function stopDraw() {
    releaseTool(MEASURE_LAYER_ID);
    drawTool?.deactivate();
    active.value = false;
    props.kernel?.setCursor?.('');
  }

  /** 右键完成当前测量并退出 */
  function onContextMenu(event) {
    if (!active.value) return;
    event?.preventDefault?.();
    drawTool?.finish();
    stopDraw();
  }

  /** 被其他浮层顶掉时收起面板：结束绘制但保留结果 */
  function hidePanel() {
    stopDraw();
    releasePanel(MEASURE_LAYER_ID);
    panelVisible.value = false;
  }

  /** 收起状态下点击角标：重新展开面板查看已有结果，不自动开始绘制 */
  function openPanel() {
    claimPanel(MEASURE_LAYER_ID, hidePanel);
    panelVisible.value = true;
  }

  function clearAll() {
    // 先结束会话，避免绘制会话仍指向即将被替换的图层 source
    stopDraw();
    results.value = [];
    ensureLayer();
    emits('remove', null);
  }

  /** 收起面板：结束绘制但保留已有结果，不丢失量算数据 */
  function close() {
    stopDraw();
    hidePanel();
    emits('cancel');
  }

  /** 供父组件统一清理 */
  function onClear() {
    stopDraw();
    results.value = [];
    ensureLayer();
    hidePanel();
  }

  onMounted(() => window.addEventListener('keydown', onKeydown));

  /** Esc 结束测量；输入框内的 Esc 留给输入框自己处理 */
  function onKeydown(event) {
    if (event.key !== 'Escape' || !active.value) return;
    const tag = event.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    // 测量优先消费 Esc，避免同时触发页面的「关闭浮层」
    event.stopImmediatePropagation();
    stopDraw();
  }

  onBeforeUnmount(() => {
    releaseTool(MEASURE_LAYER_ID);
    releasePanel(MEASURE_LAYER_ID);
    offContextMenu?.();
    offContextMenu = null;
    window.removeEventListener('keydown', onKeydown);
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
    width: 100%;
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

  .trigger-count {
    position: absolute;
    top: -6px;
    right: -6px;
    min-width: 15px;
    padding: 0 4px;
    border: none;
    border-radius: 999px;
    background: #f59e0b;
    box-shadow: 0 2px 6px rgba(180, 83, 9, 0.35);
    font-size: 10px;
    line-height: 15px;
    color: #ffffff;
    text-align: center;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
  }

  .trigger-count:hover {
    background: #d97706;
  }

  .panel {
    position: absolute;
    top: 0;
    left: calc(100% + 12px);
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
