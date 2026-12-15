<template>
  <div class="map-analysis" :style="style">
    <button
      v-if="!open"
      type="button"
      :class="['analysis-trigger', placementClass]"
      :style="offsetStyle"
      @click="openPanel"
    >
      分析
    </button>

    <!-- 右侧抽屉：分析是页面的主功能，打开时覆盖右侧控制卡 -->
    <section v-else class="analysis-panel" role="dialog" aria-label="空间分析">
      <header class="panel-head">
        <span class="panel-title">空间分析</span>
        <button type="button" class="icon-btn" title="关闭" aria-label="关闭分析面板" @click="closePanel">
          ×
        </button>
      </header>

      <p class="chain">查询 → 缓冲 → 叠加 → 聚合 · Worker 内执行</p>

      <div class="field">
        <label class="field-label">分析对象</label>
        <div v-if="selected" class="target">
          <span class="target-name">{{ selected.name }}</span>
          <span class="muted">{{ formatAreaKm2(selected.area) }}</span>
        </div>
        <div v-else class="target muted">请先选中一个省份，或在地图上绘制一个面</div>
      </div>

      <div class="field">
        <label class="field-label">缓冲半径 {{ distanceKm }} km</label>
        <input
          v-model.number="distance"
          type="range"
          :min="minDistance"
          :max="maxDistance"
          step="10000"
          aria-label="缓冲半径"
        />
      </div>

      <div class="actions">
        <button
          type="button"
          class="btn primary"
          :disabled="running || !selected"
          @click="runAnalysis"
        >
          {{ running ? '分析中…' : '执行分析' }}
        </button>
        <button v-if="running" type="button" class="btn" @click="cancelRun">取消</button>
        <button type="button" class="btn" :disabled="!hasResult || running" @click="clearResult">
          清除结果
        </button>
      </div>

      <p v-if="error" class="error">{{ error }}</p>
      <p v-else-if="running" class="hint">{{ progressText }}</p>

      <template v-if="hasResult">
        <dl class="meta">
          <div>
            <dt>耗时</dt>
            <dd>{{ durationText }}</dd>
          </div>
          <div>
            <dt>缓冲面</dt>
            <dd>{{ result.bufferCount }} 个</dd>
          </div>
          <div>
            <dt>交集碎片</dt>
            <dd>{{ result.overlayCount }} 个</dd>
          </div>
          <div>
            <dt>覆盖总面积</dt>
            <dd>{{ totalAreaText }}</dd>
          </div>
        </dl>

        <div class="table">
          <div class="table-row head">
            <span>省份</span>
            <span>覆盖面积</span>
            <span>占比</span>
          </div>
          <div v-for="row in result.rows" :key="row.key" class="table-row">
            <span class="cell-key" :title="row.key">{{ row.key }}</span>
            <span class="cell-area">{{ row.areaText }}</span>
            <span class="cell-percent">
              <i class="bar" :style="{ width: `${Math.max(2, row.percent)}%` }"></i>
              <em>{{ row.percent }}%</em>
            </span>
          </div>
        </div>

        <div class="actions">
          <button type="button" class="btn" @click="locateResult">定位结果</button>
        </div>
      </template>

      <p v-else-if="!running" class="hint">选中省份或绘制一个面后执行，结果会叠加到地图上</p>
    </section>
  </div>
</template>

<script setup>
  import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import { LayerGroupType, LayerKind } from '../../kernel/index.js';
  import { claimPanel, releasePanel } from '../../panelRegistry.js';
  import { createAnalysisClient } from '../../analysis/worker/index.js';
  import {
    BUFFER_PRESETS,
    DEFAULT_BUFFER_DISTANCE,
    createAggregateSteps,
    createBufferSteps,
    createOverlaySteps,
    formatAreaKm2,
    formatDuration,
    summarizeRows,
    toFeaturePayload,
  } from './analysisChain.js';

  defineOptions({ name: 'com-map-analysis' });

  /** 与其它工具浮层互斥的标识 */
  const PANEL_ID = 'analysis';

  const BUFFER_LAYER_ID = 'analysis:buffer';
  const OVERLAY_LAYER_ID = 'analysis:overlay';

  const props = defineProps({
    /** 渲染内核实例 */
    kernel: { type: Object, default: null },
    /** 参与分析的全量要素（经纬度几何），会一次性送进 Worker */
    features: { type: Array, default: () => [] },
    /** 当前选中的要素：{ id, name, area, geometry } */
    selected: { type: Object, default: null },
    /** 触发按钮的停靠位置 */
    placement: { type: String, default: 'top-right' },
    offsetX: { type: Number, default: 0 },
    offsetY: { type: Number, default: 0 },
    style: { type: Object, default: () => ({}) },
  });

  const emits = defineEmits(['complete', 'clear']);

  const minDistance = BUFFER_PRESETS[0];
  const maxDistance = BUFFER_PRESETS[BUFFER_PRESETS.length - 1];

  const open = ref(false);
  const running = ref(false);
  const error = ref('');
  const progressStep = ref(0);
  const progressTotal = ref(0);
  const distance = ref(DEFAULT_BUFFER_DISTANCE);

  const result = shallowRef(null);
  /** 原始算子结果，内核重建（切投影）后用来重新上图 */
  const rawLayers = shallowRef({ buffer: null, overlay: null });

  const placementClass = `is-${props.placement}`;

  const offsetStyle = computed(() => ({
    transform: `translate(${props.offsetX}px, ${props.offsetY}px)`,
  }));

  const distanceKm = computed(() => Math.round(distance.value / 1000));
  const hasResult = computed(() => Boolean(result.value));
  const durationText = computed(() => formatDuration(result.value?.duration ?? 0));
  const totalAreaText = computed(() => formatAreaKm2(result.value?.totals?.area ?? 0));
  const progressText = computed(() =>
    progressTotal.value ? `分析中… 第 ${progressStep.value}/${progressTotal.value} 段` : '分析中…'
  );

  /** 长驻 Worker：init 只传一次几何，之后每次分析只传编排步骤 */
  let client = null;
  /** 当前分析任务的取消句柄 */
  let runController = null;

  function ensureClient() {
    if (!client) client = createAnalysisClient();
    return client;
  }

  /** 取消正在跑的分析；abort 会通过协议通知 Worker 停止 */
  function abortRun() {
    runController?.abort();
    runController = null;
  }

  /** 数据集变了就重建线程，避免 Worker 里留着旧几何 */
  function resetClient() {
    abortRun();
    running.value = false;
    client?.terminate();
    client = null;
  }

  watch(() => props.features, resetClient);

  // 切换分析对象后旧结果就失效了，直接清理，避免面板和地图对不上
  watch(
    () => props.selected?.id ?? null,
    () => {
      if (running.value) cancelRun();
      if (result.value || rawLayers.value.buffer || rawLayers.value.overlay) clearResult();
    }
  );

  function drawResult(bufferLayer, overlayLayer) {
    const kernel = props.kernel;
    if (!kernel) return;

    if (bufferLayer?.features?.length) {
      kernel.addLayer({
        id: BUFFER_LAYER_ID,
        kind: LayerKind.VECTOR,
        groupType: LayerGroupType.ANALYSIS,
        features: bufferLayer.features,
        style: {
          fillColor: 'rgba(245, 158, 11, 0.12)',
          strokeColor: '#f59e0b',
          strokeWidth: 1.8,
        },
      });
    }

    if (overlayLayer?.features?.length) {
      kernel.addLayer({
        id: OVERLAY_LAYER_ID,
        kind: LayerKind.VECTOR,
        groupType: LayerGroupType.ANALYSIS,
        zIndex: 401,
        features: overlayLayer.features,
        style: {
          fillColor: 'rgba(239, 68, 68, 0.42)',
          strokeColor: '#b91c1c',
          strokeWidth: 1,
        },
      });
    }
  }

  function clearLayers() {
    props.kernel?.removeLayer(BUFFER_LAYER_ID);
    props.kernel?.removeLayer(OVERLAY_LAYER_ID);
  }

  function clearResult() {
    clearLayers();
    rawLayers.value = { buffer: null, overlay: null };
    result.value = null;
    error.value = '';
    emits('clear');
  }

  async function runAnalysis() {
    if (!props.selected?.geometry) {
      error.value = '请先选中一个省份，或在地图上绘制一个面';
      return;
    }

    // 上一次还没结束就再次执行，先取消旧的，避免结果互相覆盖
    abortRun();
    const controller = new AbortController();
    runController = controller;
    const { signal } = controller;

    running.value = true;
    error.value = '';
    progressStep.value = 0;
    result.value = null;
    rawLayers.value = { buffer: null, overlay: null };
    clearLayers();

    const startedAt = performance.now();

    try {
      const instance = ensureClient();
      // 几何只传一次，之后每段只传编排步骤
      await instance.init(toFeaturePayload(props.features));
      if (signal.aborted) return;
      progressTotal.value = 3;

      // 第一段：省级对象先查询再缓冲；绘制出来的面直接作为缓冲输入
      progressStep.value = 1;
      const isSketch = props.selected?.kind === 'sketch';
      const bufferRunOptions = { signal };
      if (isSketch) {
        bufferRunOptions.source = {
          features: toFeaturePayload([
            {
              id: props.selected.id,
              geometry: props.selected.geometry,
              properties: { name: props.selected.name },
            },
          ]),
          count: 1,
        };
      }
      const bufferLayer = (
        await instance.run(
          createBufferSteps({
            selected: props.selected,
            distance: distance.value,
            useSource: isSketch,
          }),
          bufferRunOptions
        )
      ).data;
      if (signal.aborted) return;

      // 第二段：缓冲面与省级面求交，起点显式换成全部省级面
      progressStep.value = 2;
      const overlayLayer = (
        await instance.run(createOverlaySteps({ bufferLayer }), {
          source: toFeaturePayload(props.features),
          signal,
        })
      ).data;
      if (signal.aborted) return;

      // 第三段：对交集碎片聚合，起点是上一段的碎片
      progressStep.value = 3;
      const table = (
        await instance.run(createAggregateSteps(), {
          source: toFeaturePayload(overlayLayer?.features ?? []),
          signal,
        })
      ).data;
      if (signal.aborted) return;

      const duration = performance.now() - startedAt;
      rawLayers.value = { buffer: bufferLayer, overlay: overlayLayer };
      drawResult(bufferLayer, overlayLayer);

      result.value = {
        duration,
        bufferCount: bufferLayer?.count ?? 0,
        overlayCount: overlayLayer?.count ?? 0,
        rows: summarizeRows(table?.rows ?? [], table?.totals ?? {}),
        totals: table?.totals ?? {},
        bbox: overlayLayer?.bbox ?? bufferLayer?.bbox ?? null,
        // 供 3D 地球复用分析结果，避免在另一个视图里重新算一遍
        overlayFeatures: overlayLayer?.features ?? [],
        bufferFeatures: bufferLayer?.features ?? [],
      };
      emits('complete', result.value);
    } catch (err) {
      // 主动取消不当作错误
      if (!signal.aborted) error.value = err?.message || '分析失败';
    } finally {
      // 只有仍是当前任务时才收尾，避免旧任务覆盖新任务的状态
      if (runController === controller) {
        runController = null;
        running.value = false;
      }
    }
  }

  /** 用户点击取消 */
  function cancelRun() {
    if (!running.value) return;
    abortRun();
    running.value = false;
    progressStep.value = 0;
    progressTotal.value = 0;
    error.value = '';
  }

  function locateResult() {
    const bbox = result.value?.bbox;
    if (!bbox) return;
    props.kernel?.fitLonLatExtent(bbox);
  }

  function openPanel() {
    claimPanel(PANEL_ID, closePanel);
    open.value = true;
  }

  function closePanel() {
    releasePanel(PANEL_ID);
    open.value = false;
  }

  /** 切投影会重建内核，分析图层需要重新挂上去 */
  watch(
    () => props.kernel,
    (kernel) => {
      if (!kernel) return;
      const { buffer, overlay } = rawLayers.value;
      if (buffer || overlay) drawResult(buffer, overlay);
    }
  );

  onBeforeUnmount(() => {
    releasePanel(PANEL_ID);
    resetClient();
  });

  defineExpose({ runAnalysis, clearResult });
</script>

<style scoped>
  .map-analysis {
    position: absolute;
    inset: 0;
    /* 只有抽屉与触发按钮接收事件 */
    pointer-events: none;
    z-index: 13;
  }

  .is-top-left {
    top: 16px;
    left: 16px;
  }

  .is-top-right {
    top: 16px;
    right: 16px;
  }

  .is-bottom-left {
    bottom: 16px;
    left: 16px;
  }

  .is-bottom-right {
    bottom: 16px;
    right: 16px;
  }

  .analysis-trigger {
    position: absolute;
    padding: 6px 12px;
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    background: #ffffff;
    font-size: 12px;
    color: #334155;
    cursor: pointer;
    box-shadow: 0 4px 12px rgba(15, 23, 42, 0.12);
    pointer-events: auto;
  }

  .analysis-panel {
    position: absolute;
    top: 16px;
    right: 16px;
    bottom: 16px;
    width: min(320px, calc(100vw - 32px));
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px;
    border-radius: 12px;
    background: #ffffff;
    box-shadow: 0 8px 28px rgba(15, 23, 42, 0.18);
    overflow-y: auto;
    pointer-events: auto;
  }

  .panel-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .panel-title {
    font-size: 13px;
    font-weight: 600;
    color: #0f172a;
  }

  .icon-btn {
    padding: 0 2px;
    border: none;
    background: transparent;
    font-size: 15px;
    line-height: 1;
    color: #94a3b8;
    cursor: pointer;
  }

  .chain {
    margin: 0;
    font-size: 11px;
    line-height: 16px;
    color: #94a3b8;
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .field-label {
    font-size: 11px;
    color: #64748b;
  }

  .target {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    padding: 5px 8px;
    border-radius: 6px;
    background: #f8fafc;
    font-size: 12px;
    color: #0f172a;
  }

  .target-name {
    font-weight: 600;
  }

  .muted {
    font-size: 11px;
    color: #94a3b8;
  }

  .actions {
    display: flex;
    gap: 6px;
  }

  .btn {
    flex: 1 1 0;
    padding: 6px 8px;
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    background: #f8fafc;
    font-size: 12px;
    color: #334155;
    cursor: pointer;
  }

  .btn:hover:not(:disabled) {
    background: #f1f5f9;
  }

  .btn:disabled {
    color: #cbd5e1;
    cursor: not-allowed;
  }

  .btn.primary {
    border-color: #38bdf8;
    background: #f0f9ff;
    color: #0369a1;
  }

  .hint {
    margin: 0;
    font-size: 11px;
    line-height: 16px;
    color: #94a3b8;
  }

  .error {
    margin: 0;
    font-size: 11px;
    line-height: 16px;
    color: #dc2626;
  }

  .meta {
    margin: 0;
    padding: 6px 8px;
    border-radius: 6px;
    background: #f8fafc;
    font-size: 11px;
    color: #475569;
  }

  .meta div {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    padding: 1px 0;
  }

  .meta dt {
    color: #64748b;
  }

  .meta dd {
    margin: 0;
    font-variant-numeric: tabular-nums;
  }

  .table {
    display: flex;
    flex-direction: column;
    font-size: 11px;
    color: #334155;
  }

  .table-row {
    display: grid;
    grid-template-columns: 1fr auto 88px;
    align-items: center;
    gap: 8px;
    padding: 3px 0;
    border-top: 1px solid #f1f5f9;
  }

  .table-row.head {
    border-top: none;
    color: #94a3b8;
  }

  .cell-key {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .cell-area {
    font-variant-numeric: tabular-nums;
    color: #0f172a;
  }

  .cell-percent {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 4px;
    height: 16px;
  }

  .cell-percent .bar {
    position: absolute;
    left: 0;
    height: 6px;
    border-radius: 3px;
    background: rgba(239, 68, 68, 0.35);
  }

  .cell-percent em {
    position: relative;
    font-style: normal;
    font-variant-numeric: tabular-nums;
    color: #64748b;
  }
</style>
