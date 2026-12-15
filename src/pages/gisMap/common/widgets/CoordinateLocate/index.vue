<template>
  <div class="coordinate-locate">
    <button
      type="button"
      class="trigger"
      :style="style"
      :aria-expanded="active"
      @click="toggle"
    >
      <slot name="icon">
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
          <circle cx="12" cy="12" r="3.2" fill="none" stroke="currentColor" stroke-width="1.6" />
          <path
            d="M12 2v3M12 19v3M2 12h3M19 12h3"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"
          />
        </svg>
      </slot>
      <span class="trigger-name">{{ title }}</span>
    </button>

    <div
      v-if="active"
      :class="['panel', { 'is-compact': !expandStatus }]"
      role="dialog"
      aria-label="坐标定位"
    >
      <header class="panel-head">
        <span class="panel-title">坐标定位</span>
        <button type="button" class="text-btn" @click="switchMode">
          {{ mode === 'decimal' ? '度分秒' : '度数' }}
        </button>
        <button type="button" class="close-btn" title="关闭" aria-label="关闭坐标定位" @click="close">
          ×
        </button>
      </header>

      <div class="panel-body">
        <div class="field">
          <span class="field-label">经度</span>
          <input
            v-if="mode === 'decimal'"
            v-model="longitude"
            class="input"
            placeholder="例如 100.26648"
          />
          <div v-else class="dms-row">
            <input v-model="longD.degree" class="input dms" maxlength="4" />
            <span class="unit">°</span>
            <input v-model="longD.minute" class="input dms" maxlength="2" />
            <span class="unit">'</span>
            <input v-model="longD.second" class="input dms wide" maxlength="6" />
            <span class="unit">"</span>
          </div>
        </div>

        <div class="field">
          <span class="field-label">纬度</span>
          <input
            v-if="mode === 'decimal'"
            v-model="latitude"
            class="input"
            placeholder="例如 25.609593"
          />
          <div v-else class="dms-row">
            <input v-model="latD.degree" class="input dms" maxlength="4" />
            <span class="unit">°</span>
            <input v-model="latD.minute" class="input dms" maxlength="2" />
            <span class="unit">'</span>
            <input v-model="latD.second" class="input dms wide" maxlength="6" />
            <span class="unit">"</span>
          </div>
        </div>

        <p v-if="errorText" class="error">{{ errorText }}</p>
      </div>

      <footer class="panel-foot">
        <button type="button" class="confirm" :disabled="!canConfirm" @click="confirm">确认</button>
      </footer>
    </div>
  </div>
</template>

<script setup>
  import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
  import { LayerGroupType, LayerKind } from '../../kernel/index.js';
  import { dmsToDecimal, parseDms, toDms } from '../../analysis/geo/dms.js';
  import { claimPanel, releasePanel } from '../../panelRegistry.js';

  defineOptions({ name: 'com-widgets-coordinate-locate' });

  const MARKER_LAYER_ID = 'locate:marker';
  const DEFAULT_POINT = [100.26648, 25.609593];
  const PANEL_ID = 'locate';

  const props = defineProps({
    /** 渲染内核实例 */
    kernel: { type: Object, default: null },
    title: { type: String, default: '坐标定位' },
    /** 工具栏是否展开，收起时面板需要贴边显示 */
    expandStatus: { type: Boolean, default: true },
    /** 默认填充的经纬度 */
    defaultPoint: { type: Array, default: () => [100.26648, 25.609593] },
    style: { type: Object, default: () => ({}) },
  });

  const emits = defineEmits(['locate', 'close']);

  const active = ref(false);
  /** decimal：十进制度；dms：度分秒 */
  const mode = ref('decimal');
  const errorText = ref('');

  const longitude = ref(String(props.defaultPoint?.[0] ?? DEFAULT_POINT[0]));
  const latitude = ref(String(props.defaultPoint?.[1] ?? DEFAULT_POINT[1]));

  const longD = reactive({ degree: 0, minute: 0, second: 0 });
  const latD = reactive({ degree: 0, minute: 0, second: 0 });

  const canConfirm = computed(() => {
    if (mode.value === 'decimal') return Boolean(longitude.value && latitude.value);
    return true;
  });

  /** 当前输入换算成十进制度 */
  function readDecimal() {
    if (mode.value === 'decimal') {
      return [parseDms(longitude.value), parseDms(latitude.value)];
    }
    return [dmsToDecimal(longD), dmsToDecimal(latD)];
  }

  /** 输出时去掉多余的尾零 */
  function formatDecimal(value) {
    if (!Number.isFinite(value)) return '';
    return String(Number(value.toFixed(6)));
  }

  /** 坐标合法性校验 */
  function validate(lon, lat) {
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) return '坐标格式不正确';
    if (Math.abs(lon) > 180) return '经度超出 ±180° 范围';
    if (Math.abs(lat) > 90) return '纬度超出 ±90° 范围';
    return '';
  }

  /** 用点图层做定位标记，不依赖图片资源 */
  function addMarker(lonLat) {
    const kernel = props.kernel;
    if (!kernel) return;

    kernel.removeLayer(MARKER_LAYER_ID);
    kernel.addLayer({
      id: MARKER_LAYER_ID,
      kind: LayerKind.VECTOR,
      groupType: LayerGroupType.TOP,
      zIndex: 400,
      features: [
        { id: 'marker', geometry: { type: 'Point', coordinates: lonLat }, properties: {} },
      ],
      style: { pointColor: '#ef4444', pointRadius: 7, pointStrokeColor: '#ffffff' },
    });

    kernel.setCenter?.(lonLat, 12);
  }

  function removeMarker() {
    props.kernel?.removeLayer(MARKER_LAYER_ID);
  }

  function toggle() {
    if (active.value) {
      close();
      return;
    }
    active.value = true;
    // 与其它工具浮层互斥
    claimPanel(PANEL_ID, close);
  }

  function close() {
    releasePanel(PANEL_ID);
    active.value = false;
    removeMarker();
    errorText.value = '';
    emits('close');
  }

  /** 在十进制与度分秒之间转换，保留已有输入 */
  function switchMode() {
    if (mode.value === 'decimal') {
      Object.assign(longD, toDms(parseDms(longitude.value)));
      Object.assign(latD, toDms(parseDms(latitude.value)));
      mode.value = 'dms';
    } else {
      longitude.value = formatDecimal(dmsToDecimal(longD));
      latitude.value = formatDecimal(dmsToDecimal(latD));
      mode.value = 'decimal';
    }
    errorText.value = '';
  }

  function confirm() {
    const [lon, lat] = readDecimal();
    const message = validate(lon, lat);
    if (message) {
      errorText.value = message;
      removeMarker();
      return;
    }

    errorText.value = '';
    addMarker([lon, lat]);
    emits('locate', [lon, lat]);
  }

  /** 供父组件（如工具栏）统一清理 */
  function onClear() {
    removeMarker();
    errorText.value = '';
  }

  // 内核重建后原有标记会随之失效，这里同步清掉内部引用
  watch(
    () => props.kernel,
    () => removeMarker()
  );

  onBeforeUnmount(() => releasePanel(PANEL_ID));

  defineExpose({ onClear, confirm, close });
</script>

<style scoped>
  .coordinate-locate {
    position: relative;
    display: inline-block;
  }

  .trigger {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px 10px;
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    background: #ffffff;
    font-size: 12px;
    color: #334155;
    cursor: pointer;
    box-shadow: 0 4px 12px rgba(15, 23, 42, 0.12);
  }

  .trigger:hover {
    background: #f1f5f9;
  }

  .panel {
    position: absolute;
    /* 从按钮右侧展开，不压住下面的坐标拾取与绘制工具栏 */
    top: 0;
    left: calc(100% + 8px);
    z-index: 20;
    width: min(236px, calc(100vw - 124px));
    border-radius: 10px;
    background: #ffffff;
    box-shadow: 0 8px 28px rgba(15, 23, 42, 0.18);
  }

  .panel.is-compact {
    top: 0;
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

  .text-btn {
    padding: 0;
    border: none;
    background: transparent;
    font-size: 11px;
    color: #047857;
    cursor: pointer;
  }

  .close-btn {
    padding: 0 2px;
    border: none;
    background: transparent;
    font-size: 14px;
    line-height: 1;
    color: #94a3b8;
    cursor: pointer;
  }

  .close-btn:hover {
    color: #475569;
  }

  .panel-body {
    padding: 10px;
  }

  .field {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .field + .field {
    margin-top: 8px;
  }

  .field-label {
    flex: 0 0 auto;
    width: 28px;
    font-size: 12px;
    color: #475569;
  }

  .input {
    flex: 1 1 auto;
    width: 100%;
    min-width: 0;
    padding: 4px 6px;
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    font-size: 12px;
    color: #0f172a;
    outline: none;
  }

  .input:focus {
    border-color: #0fdc78;
  }

  .dms-row {
    display: flex;
    align-items: center;
    gap: 2px;
    flex: 1 1 auto;
  }

  .input.dms {
    width: 38px;
    flex: 0 0 auto;
    text-align: center;
  }

  .input.dms.wide {
    width: 52px;
  }

  .unit {
    font-size: 11px;
    color: #94a3b8;
  }

  .error {
    margin: 8px 0 0;
    font-size: 11px;
    color: #dc2626;
  }

  .panel-foot {
    padding: 0 10px 10px;
  }

  .confirm {
    width: 100%;
    padding: 5px 0;
    border: none;
    border-radius: 6px;
    background: #0fdc78;
    font-size: 12px;
    color: #004d26;
    font-weight: 600;
    cursor: pointer;
  }

  .confirm:disabled {
    background: #e2e8f0;
    color: #94a3b8;
    cursor: not-allowed;
  }
</style>
