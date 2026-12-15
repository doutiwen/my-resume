<template>
  <div class="map-sign" :style="style">
    <!-- 收起状态：只留一个入口 -->
    <button
      v-if="!panelOpen"
      type="button"
      :class="['sign-trigger', placementClass]"
      :style="offsetStyle"
      @click="openPanel"
    >
      标注
    </button>

    <section
      v-else
      :class="['sign-panel', placementClass]"
      :style="offsetStyle"
      role="dialog"
      :aria-label="title"
    >
      <header class="sign-head">
        <span class="sign-title">{{ title }}</span>
        <button type="button" class="icon-btn" title="关闭" aria-label="关闭标注面板" @click="closePanel">
          ×
        </button>
      </header>

      <div class="sign-actions">
        <button
          type="button"
          :class="['sign-btn', 'primary', drawing && 'is-active']"
          @click="toggleDraw"
        >
          {{ drawing ? '结束标注' : '添加标记' }}
        </button>
        <button
          type="button"
          :class="['sign-btn', pendingClear && 'danger']"
          :disabled="!markers.length"
          @click="onClearClick"
        >
          {{ pendingClear ? '确认清空' : '清空' }}
        </button>
      </div>

      <p v-if="drawing" class="sign-hint">在地图上单击放置标记，可连续添加</p>
      <p v-else-if="!markers.length" class="sign-hint">还没有标记</p>

      <ul v-if="markers.length" class="sign-list">
        <li
          v-for="marker in markers"
          :key="marker.id"
          :class="['sign-item', editing?.id === marker.id && 'is-active']"
        >
          <span class="dot" :style="{ backgroundColor: marker.color }"></span>
          <div class="item-main">
            <span class="name" :title="marker.name" @click="locate(marker)">{{ marker.name }}</span>
            <span class="coord">{{ formatLonLat(marker.lonLat) }}</span>
          </div>
          <button type="button" class="link" @click="editMarker(marker)">编辑</button>
          <button type="button" class="link danger" @click="onDeleteClick(marker)">
            {{ pendingDeleteId === marker.id ? '确认删除' : '删除' }}
          </button>
        </li>
      </ul>
    </section>

    <!-- 编辑气泡：位置由 kernel.lonLatToScreen 计算，随视图变化跟随要素 -->
    <div
      v-if="editing && popup.visible"
      ref="popupRef"
      :class="['sign-popup', { 'is-below': !popup.above }]"
      :style="{ left: `${popup.left}px`, top: `${popup.top}px` }"
      role="dialog"
      aria-label="编辑标记"
    >
      <input
        ref="nameInputRef"
        v-model.trim="editing.name"
        class="sign-input"
        maxlength="20"
        placeholder="标记名称"
        aria-label="标记名称"
        @keyup.enter="saveEditing"
        @keyup.esc="cancelEditing"
      />
      <div class="popup-actions">
        <button type="button" class="sign-btn primary" @click="saveEditing">保存</button>
        <button type="button" class="sign-btn" @click="cancelEditing">取消</button>
      </div>
    </div>
  </div>
</template>

<script setup>
  import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
  import { DrawType, KernelEvent, LayerGroupType, LayerKind } from '../../kernel/index.js';
  import {
    MARKER_DRAFT_LAYER_ID,
    MARKER_LAYER_ID,
    createMarkerId,
    createMarkerLayerSpec,
    formatLonLat,
    loadMarkers,
    pickMarkerColor,
    saveMarkers,
  } from './markers.js';
  import { activateTool, releaseTool } from '../../toolRegistry.js';
  import { claimPanel, releasePanel } from '../../panelRegistry.js';

  defineOptions({ name: 'com-map-sign' });

  /** 与其它工具浮层互斥的标识 */
  const PANEL_ID = 'sign';

  const props = defineProps({
    /** 渲染内核实例 */
    kernel: { type: Object, default: null },
    title: { type: String, default: '我的标记' },
    /** localStorage 键名，便于同一页面放多个互不干扰的标注工具 */
    storageKey: { type: String, default: 'gisMap:markers' },
    /** 面板停靠位置，与内核 addWidget 的位置枚举一致 */
    placement: { type: String, default: 'top-left' },
    /** 在停靠位置基础上的像素偏移，便于与页面上其他挂件错开 */
    offsetX: { type: Number, default: 0 },
    offsetY: { type: Number, default: 0 },
    style: { type: Object, default: () => ({}) },
  });

  const emits = defineEmits(['change', 'locate', 'complete']);

  const panelOpen = ref(false);
  const drawing = ref(false);
  const markers = ref(loadMarkers(props.storageKey));
  const pendingClear = ref(false);
  const pendingDeleteId = ref(null);
  let confirmTimer = null;
  const editing = ref(null);
  const nameInputRef = ref(null);
  const popupRef = ref(null);
  const popup = reactive({ visible: false, left: 0, top: 0, above: true });
  /** 气泡尺寸缓存：挂载后测一次，避免逐帧读取 offsetWidth 触发重排 */
  const popupSize = { width: 176, height: 84 };

  const placementClass = `is-${props.placement}`;

  /** 标注放置与绘制、测量互斥 */
  const DRAW_TOOL_ID = 'sign:draw';

  /** 偏移用 transform 实现，不影响绝对定位的锚点 */
  const offsetStyle = computed(() => ({
    transform: `translate(${props.offsetX}px, ${props.offsetY}px)`,
  }));

  let session = null;
  let offViewChange = null;
  let offViewRender = null;
  let offMarkerClick = null;

  /** 标记图层整体重建：数据量小，重建比增量维护 source 更简单，也不用碰引擎内部对象 */
  function syncLayer() {
    const kernel = props.kernel;
    if (!kernel) return;
    kernel.removeLayer(MARKER_LAYER_ID);
    if (!markers.value.length) return;
    kernel.addLayer(createMarkerLayerSpec(markers.value));
  }

  /** 绘制用的临时图层；每次重开绘制会话都要换成新的 source */
  function ensureDraftLayer() {
    const kernel = props.kernel;
    if (!kernel) return;
    kernel.removeLayer(MARKER_DRAFT_LAYER_ID);
    kernel.addLayer({
      id: MARKER_DRAFT_LAYER_ID,
      kind: LayerKind.VECTOR,
      groupType: LayerGroupType.SKETCH,
      features: [],
      style: {
        pointColor: '#0ea5e9',
        pointRadius: 6,
        pointStrokeColor: '#ffffff',
        pointStrokeWidth: 2,
      },
    });
  }

  function destroySession() {
    session?.destroy();
    session = null;
  }

  function startDraw() {
    const kernel = props.kernel;
    if (!kernel) return;
    activateTool(DRAW_TOOL_ID, stopDraw);
    destroySession();
    ensureDraftLayer();

    session = kernel.createDrawSession(DrawType.POINT, { layerId: MARKER_DRAFT_LAYER_ID });
    session.on('complete', onDrawComplete);
    session.activate();
    drawing.value = true;
    kernel.setCursor?.('crosshair');
  }

  function stopDraw() {
    releaseTool(DRAW_TOOL_ID);
    destroySession();
    drawing.value = false;
    props.kernel?.setCursor?.('');
  }

  function toggleDraw() {
    if (drawing.value) {
      stopDraw();
      return;
    }
    startDraw();
  }

  /** 放置一个标记后立刻重建会话：旧会话持有的是已经换掉的草图 source */
  function onDrawComplete(payload) {
    const coordinates = payload?.geometry?.coordinates;
    if (!Array.isArray(coordinates) || coordinates.length !== 2) return;

    const marker = {
      id: createMarkerId(),
      name: `标记 ${markers.value.length + 1}`,
      lonLat: [coordinates[0], coordinates[1]],
      color: pickMarkerColor(markers.value.length),
    };

    markers.value = [...markers.value, marker];
    persist();
    syncLayer();
    startDraw();
    openEditor(marker);
    emits('complete', marker);
  }

  function persist() {
    saveMarkers(props.storageKey, markers.value);
    emits('change', markers.value);
  }

  function openEditor(marker) {
    editing.value = { ...marker };
    nextTick(() => {
      syncPopupPosition();
      nameInputRef.value?.focus();
      nameInputRef.value?.select?.();
      // 气泡挂载后缓存真实尺寸，再按边界校正一次
      nextTick(() => {
        popupSize.width = popupRef.value?.offsetWidth || popupSize.width;
        popupSize.height = popupRef.value?.offsetHeight || popupSize.height;
        syncPopupPosition();
      });
    });
  }

  function editMarker(marker) {
    openEditor(marker);
  }

  function saveEditing() {
    const current = editing.value;
    if (!current) return;
    markers.value = markers.value.map((marker) =>
      marker.id === current.id
        ? { ...marker, name: current.name || marker.name }
        : marker
    );
    persist();
    syncLayer();
    editing.value = null;
  }

  function cancelEditing() {
    editing.value = null;
  }

  /** 气泡跟随要素：把经纬度换算成屏幕像素，并做视口边界钳制 */
  function syncPopupPosition() {
    const kernel = props.kernel;
    if (!editing.value || !kernel?.lonLatToScreen) {
      popup.visible = false;
      return;
    }
    const pixel = kernel.lonLatToScreen(editing.value.lonLat);
    if (!pixel) {
      popup.visible = false;
      return;
    }

    const [viewWidth, viewHeight] = kernel.getSize?.() ?? [0, 0];
    // 尺寸取挂载后缓存的值
    const { width, height } = popupSize;
    const margin = 8;
    const halfWidth = width / 2;

    // 水平方向夹紧，避免靠近左右边缘时被裁掉
    const minLeft = halfWidth + margin;
    const maxLeft = Math.max(minLeft, viewWidth - halfWidth - margin);
    popup.left = Math.round(Math.min(Math.max(pixel[0], minLeft), maxLeft));

    // 默认放在标记点上方；上方空间不足时翻到下方，避免顶出视口
    popup.above = pixel[1] - height - 12 >= margin;
    if (popup.above) {
      popup.top = Math.round(pixel[1]);
    } else {
      const maxTop = Math.max(margin, viewHeight - height - 12 - margin);
      popup.top = Math.round(Math.min(Math.max(pixel[1], margin), maxTop));
    }

    popup.visible = true;
  }

  function locate(marker) {
    props.kernel?.setCenter(marker.lonLat, Math.max(props.kernel.getZoom?.() ?? 0, 6));
    emits('locate', marker);
  }

  function removeMarker(marker) {
    markers.value = markers.value.filter((item) => item.id !== marker.id);
    if (editing.value?.id === marker.id) editing.value = null;
    persist();
    syncLayer();
  }

  /** 二次确认复位 */
  function resetConfirm() {
    pendingClear.value = false;
    pendingDeleteId.value = null;
    if (confirmTimer) {
      clearTimeout(confirmTimer);
      confirmTimer = null;
    }
  }

  /** 第一次点击进入确认态，3 秒内没有再次点击就自动复原 */
  function armConfirm(target) {
    if (confirmTimer) clearTimeout(confirmTimer);
    confirmTimer = setTimeout(() => {
      confirmTimer = null;
      pendingClear.value = false;
      pendingDeleteId.value = null;
    }, 3000);

    if (target === 'clear') {
      pendingClear.value = true;
      pendingDeleteId.value = null;
    } else {
      pendingDeleteId.value = target;
      pendingClear.value = false;
    }
  }

  function onClearClick() {
    if (!markers.value.length) return;
    if (pendingClear.value) {
      resetConfirm();
      clearAll();
      return;
    }
    armConfirm('clear');
  }

  function onDeleteClick(marker) {
    if (pendingDeleteId.value === marker.id) {
      resetConfirm();
      removeMarker(marker);
      return;
    }
    armConfirm(marker.id);
  }

  function clearAll() {
    resetConfirm();
    stopDraw();
    markers.value = [];
    editing.value = null;
    persist();
    syncLayer();
  }

  function openPanel() {
    claimPanel(PANEL_ID, closePanel);
    panelOpen.value = true;
    syncLayer();
  }

  function closePanel() {
    releasePanel(PANEL_ID);
    resetConfirm();
    stopDraw();
    editing.value = null;
    panelOpen.value = false;
  }

  /** 点击地图上的标记点直接打开编辑气泡 */
  function onMarkerClick(event) {
    // 正在连续放置标记时，点击交给绘制会话
    if (drawing.value) return;
    const kernel = props.kernel;
    const feature = kernel?.pickFeatureAt?.(event.pixel, {
      layerFilter: (layer) => layer.get('id') === MARKER_LAYER_ID,
    });
    if (!feature) return;
    const marker = markers.value.find((item) => item.id === feature.getId());
    if (!marker) return;

    claimPanel(PANEL_ID, closePanel);
    panelOpen.value = true;
    openEditor(marker);
  }

  /** 内核可能后置注入：绑定标记图层与视图变化 */
  function bindKernel(kernel) {
    offViewChange?.();
    offViewChange = null;
    offViewRender?.();
    offViewRender = null;
    offMarkerClick?.();
    offMarkerClick = null;
    stopDraw();

    if (!kernel?.on) return;
    syncLayer();
    // 点击标记直接进入编辑；VIEW_RENDER 覆盖平移动画的每一帧
    offMarkerClick = kernel.on(KernelEvent.CLICK, onMarkerClick);
    offViewRender = kernel.on(KernelEvent.VIEW_RENDER, syncPopupPosition);
    offViewChange = kernel.on(KernelEvent.VIEW_CHANGE, syncPopupPosition);
  }

  watch(() => props.kernel, bindKernel, { immediate: true });

  /** Esc 结束连续标注；输入框内的 Esc 留给「取消编辑」 */
  function onKeydown(event) {
    if (event.key !== 'Escape' || !drawing.value) return;
    const tag = event.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    // 放置标注优先消费 Esc，避免同时关闭标注面板
    event.stopImmediatePropagation();
    stopDraw();
  }

  onMounted(() => window.addEventListener('keydown', onKeydown));

  onBeforeUnmount(() => {
    releaseTool(DRAW_TOOL_ID);
    releasePanel(PANEL_ID);
    resetConfirm();
    window.removeEventListener('keydown', onKeydown);
    destroySession();
    offViewChange?.();
    offViewChange = null;
    offViewRender?.();
    offViewRender = null;
    offMarkerClick?.();
    offMarkerClick = null;
  });

  defineExpose({ clearAll, markers });
</script>

<style scoped>
  .map-sign {
    position: absolute;
    inset: 0;
    /* 只有面板与气泡接收事件，避免整层挡住地图交互；
       层级高于其他挂件，工具面板打开时不被压住 */
    pointer-events: none;
    z-index: 12;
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

  .sign-trigger,
  .sign-panel {
    position: absolute;
    pointer-events: auto;
  }

  .sign-trigger {
    padding: 6px 12px;
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    background: #ffffff;
    font-size: 12px;
    color: #334155;
    cursor: pointer;
    box-shadow: 0 4px 12px rgba(15, 23, 42, 0.12);
  }

  .sign-panel {
    width: min(236px, calc(100vw - 32px));
    max-height: 60%;
    display: flex;
    flex-direction: column;
    padding: 10px;
    border-radius: 10px;
    background: #ffffff;
    box-shadow: 0 6px 20px rgba(15, 23, 42, 0.16);
  }

  .sign-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .sign-title {
    font-size: 12px;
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

  .sign-actions {
    display: flex;
    gap: 6px;
    margin-top: 8px;
  }

  .sign-btn {
    flex: 1 1 0;
    padding: 5px 8px;
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    background: #f8fafc;
    font-size: 12px;
    color: #334155;
    cursor: pointer;
  }

  .sign-btn:hover:not(:disabled) {
    background: #f1f5f9;
  }

  .sign-btn:disabled {
    color: #cbd5e1;
    cursor: not-allowed;
  }

  .sign-btn.primary {
    border-color: #38bdf8;
    background: #f0f9ff;
    color: #0369a1;
  }

  .sign-btn.danger {
    border-color: #fca5a5;
    background: #fef2f2;
    color: #b91c1c;
  }

  .sign-btn.primary.is-active {
    border-color: #0ea5e9;
    background: #0ea5e9;
    color: #ffffff;
  }

  .sign-hint {
    margin: 8px 0 0;
    font-size: 11px;
    line-height: 16px;
    color: #94a3b8;
  }

  .sign-list {
    margin: 8px 0 0;
    padding: 0;
    list-style: none;
    overflow-y: auto;
  }

  .sign-item {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 5px 0;
    border-top: 1px solid #f1f5f9;
  }

  .sign-item.is-active {
    background: #f0f9ff;
  }

  .dot {
    flex: 0 0 auto;
    width: 8px;
    height: 8px;
    border-radius: 50%;
  }

  .item-main {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }

  .name {
    overflow: hidden;
    font-size: 12px;
    color: #334155;
    text-overflow: ellipsis;
    white-space: nowrap;
    cursor: pointer;
  }

  .coord {
    font-size: 10px;
    color: #94a3b8;
    font-variant-numeric: tabular-nums;
  }

  .link {
    padding: 0;
    border: none;
    background: transparent;
    font-size: 11px;
    color: #0284c7;
    cursor: pointer;
  }

  .link.danger {
    color: #dc2626;
  }

  .sign-popup {
    position: absolute;
    display: flex;
    flex-direction: column;
    gap: 6px;
    width: 176px;
    padding: 8px;
    border-radius: 8px;
    background: #ffffff;
    box-shadow: 0 8px 24px rgba(15, 23, 42, 0.22);
    /* 气泡底边落在标记点上方 */
    transform: translate(-50%, calc(-100% - 12px));
    pointer-events: auto;
  }

  /* 靠近视口顶部时翻到标记点下方 */
  .sign-popup.is-below {
    transform: translate(-50%, 12px);
  }

  .sign-input {
    width: 100%;
    box-sizing: border-box;
    padding: 4px 6px;
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    font-size: 12px;
    color: #0f172a;
    outline: none;
  }

  .sign-input:focus {
    border-color: #38bdf8;
  }

  .popup-actions {
    display: flex;
    gap: 6px;
  }
</style>
