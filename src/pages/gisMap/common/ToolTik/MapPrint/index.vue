<template>
  <div class="map-print" :style="style">
    <button
      v-if="!panelOpen"
      type="button"
      :class="['print-trigger', placementClass]"
      :style="offsetStyle"
      @click="openPanel"
    >
      出图
    </button>

    <section
      v-else
      :class="['print-panel', placementClass]"
      :style="offsetStyle"
      role="dialog"
      aria-label="地图出图"
    >
      <header class="print-head">
        <span class="print-title">地图出图</span>
        <button type="button" class="icon-btn" title="关闭" aria-label="关闭出图面板" @click="closePanel">
          ×
        </button>
      </header>

      <div class="field">
        <label class="field-label">图名</label>
        <input
          v-model.trim="form.title"
          class="text-input"
          maxlength="30"
          placeholder="图幅标题"
          aria-label="图名"
        />
      </div>

      <div class="field-row">
        <div class="field">
          <label class="field-label">版面</label>
          <select v-model="form.layout" class="text-input" aria-label="版面">
            <option value="landscape">横向</option>
            <option value="portrait">纵向</option>
          </select>
        </div>
        <div class="field">
          <label class="field-label">纸张</label>
          <select v-model="form.paper" class="text-input" aria-label="纸张">
            <option value="A4">A4</option>
            <option value="A3">A3</option>
          </select>
        </div>
      </div>

      <div class="field">
        <label class="field-label">页边距 {{ form.marginMm }} mm</label>
        <input
          v-model.number="form.marginMm"
          type="range"
          min="10"
          max="40"
          step="1"
          aria-label="页边距"
        />
      </div>

      <label class="check">
        <input v-model="form.showScaleBar" type="checkbox" />
        <span>显示比例尺</span>
      </label>
      <label class="check">
        <input v-model="form.showNorthArrow" type="checkbox" />
        <span>显示指北针</span>
      </label>
      <label class="check">
        <input v-model="form.showCartouche" type="checkbox" />
        <span>显示图签</span>
      </label>

      <template v-if="legendItems.length">
        <label class="check">
          <input v-model="form.showLegend" type="checkbox" />
          <span>显示图例</span>
        </label>
        <div v-if="form.showLegend" class="legend-items">
          <label v-for="item in legendItems" :key="item.key" class="check small">
            <input v-model="item.checked" type="checkbox" />
            <span class="swatch" :style="{ backgroundColor: item.color }"></span>
            <span class="legend-text">{{ item.label }}</span>
          </label>
        </div>
      </template>

      <dl class="meta">
        <div>
          <dt>当前视图比例尺</dt>
          <dd>{{ liveScaleText }}</dd>
        </div>
        <div>
          <dt>成图比例尺</dt>
          <dd>{{ resultScaleText || '—' }}</dd>
        </div>
        <div>
          <dt>纸张像素</dt>
          <dd>{{ paperSize.widthPx }} × {{ paperSize.heightPx }}</dd>
        </div>
      </dl>

      <div class="actions">
        <button
          type="button"
          class="print-btn primary"
          :disabled="generating"
          @click="generatePreview"
        >
          {{ generating ? '正在出图…' : '生成预览' }}
        </button>
      </div>
      <div class="actions">
        <button type="button" class="print-btn" :disabled="!previewUrl" @click="download">
          下载 PNG
        </button>
        <button type="button" class="print-btn" :disabled="!previewUrl" @click="printImage">
          打印
        </button>
      </div>

      <p v-if="error" class="error">{{ error }}</p>
      <div v-if="previewUrl" class="preview">
        <img :src="previewUrl" alt="出图预览" />
      </div>
      <p v-else class="hint">调整参数后点击「生成预览」</p>
    </section>
  </div>
</template>

<script setup>
  import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue';
  import { KernelEvent } from '../../kernel/index.js';
  import { claimPanel, releasePanel } from '../../panelRegistry.js';
  import { composePrintCanvas } from './printCanvas.js';
  import {
    CARTOUCHE_HEIGHT,
    computePrintBox,
    computeScaleDenominator,
    coverCrop,
    formatScaleRatio,
    getPaperSizePx,
    mmToPx,
    pickScaleBar,
  } from './printLayout.js';

  defineOptions({ name: 'com-map-print' });

  /** 与其它工具浮层互斥的标识 */
  const PANEL_ID = 'print';

  const props = defineProps({
    /** 渲染内核实例 */
    kernel: { type: Object, default: null },
    /** 图例数据，结构同 Legend 组件：[{ name?, entries: [{ label, color? }] }] */
    legendGroups: { type: Array, default: () => [] },
    /** 图名默认值 */
    defaultTitle: { type: String, default: '用地选址合规预检图' },
    /** 图签中的项目/范围名称 */
    projectName: { type: String, default: '' },
    /** 图签中的坐标系说明 */
    crsText: { type: String, default: 'CGCS2000（EPSG:4490）' },
    footerText: { type: String, default: '用地选址合规预检 · 演示数据，不作为审批法定依据' },
    /** 面板停靠位置，与内核 addWidget 的位置枚举一致 */
    placement: { type: String, default: 'top-right' },
    /** 在停靠位置基础上的像素偏移，便于与页面上其他挂件错开 */
    offsetX: { type: Number, default: 0 },
    offsetY: { type: Number, default: 0 },
    style: { type: Object, default: () => ({}) },
  });

  const emits = defineEmits(['export', 'close']);

  const EXPORT_LIMIT = 4; // 导出像素比上限，避免大屏下导出超大位图

  const panelOpen = ref(false);
  const generating = ref(false);
  const previewUrl = ref('');
  const resultScaleText = ref('');
  const error = ref('');
  const viewTick = ref(0);

  const form = reactive({
    title: props.defaultTitle,
    layout: 'landscape',
    paper: 'A4',
    marginMm: 15,
    showScaleBar: true,
    showNorthArrow: true,
    showCartouche: true,
    showLegend: true,
  });

  const placementClass = `is-${props.placement}`;

  /** 偏移用 transform 实现，不影响绝对定位的锚点 */
  const offsetStyle = computed(() => ({
    transform: `translate(${props.offsetX}px, ${props.offsetY}px)`,
  }));

  const paperSize = computed(() => getPaperSizePx(form.paper, form.layout));

  /** 图例项拍平后加上勾选状态，方便在面板里逐项取舍 */
  const legendItems = ref([]);
  watch(
    () => props.legendGroups,
    (groups) => {
      legendItems.value = (groups ?? []).flatMap((group, groupIndex) =>
        (group.entries ?? []).map((entry, entryIndex) => ({
          key: `${groupIndex}-${entryIndex}`,
          label: entry.label ?? '',
          color: entry.color,
          checked: true,
        }))
      );
      invalidatePreview();
    },
    { immediate: true, deep: true }
  );

  const selectedLegendEntries = computed(() =>
    legendItems.value
      .filter((item) => item.checked)
      .map((item) => ({ label: item.label, color: item.color }))
  );

  /** 屏幕比例尺：1 像素对应的地面米数换算到 96dpi 纸面 */
  const liveScaleText = computed(() => {
    // 依赖 viewTick：视图变化后重新求值
    void viewTick.value;
    const metersPerPixel = props.kernel?.getMetersPerPixel?.() ?? 0;
    const widthPx = paperSize.value.widthPx;
    return formatScaleRatio(
      computeScaleDenominator({ metersPerPixel, croppedCssWidth: widthPx, boxWidthPx: widthPx })
    );
  });

  let offViewChange = null;

  function invalidatePreview() {
    previewUrl.value = '';
    resultScaleText.value = '';
    error.value = '';
  }

  /** 参数或视图变化后旧预览就失效了，避免拿旧图去打印 */
  watch(
    () => [
      form.title,
      form.layout,
      form.paper,
      form.marginMm,
      form.showScaleBar,
      form.showNorthArrow,
      form.showCartouche,
      form.showLegend,
      props.projectName,
      props.crsText,
      selectedLegendEntries.value.length,
      viewTick.value,
    ],
    invalidatePreview
  );

  function bindKernel(kernel) {
    offViewChange?.();
    offViewChange = null;
    invalidatePreview();
    if (!kernel?.on) return;
    offViewChange = kernel.on(KernelEvent.VIEW_CHANGE, () => {
      viewTick.value += 1;
    });
  }

  watch(() => props.kernel, bindKernel, { immediate: true });

  // 切换拟用地范围时同步更新默认图名（用户仍可在面板内手动修改）
  watch(
    () => props.defaultTitle,
    (title) => {
      if (!title) return;
      form.title = title;
      invalidatePreview();
    }
  );

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('地图位图加载失败'));
      image.src = src;
    });
  }

  /** 2026年12月 */
  function formatDate(date) {
    return `${date.getFullYear()}年${String(date.getMonth() + 1).padStart(2, '0')}月`;
  }

  async function generatePreview() {
    const kernel = props.kernel;
    if (!kernel?.toDataURL) {
      error.value = '地图尚未就绪';
      return;
    }

    generating.value = true;
    error.value = '';
    try {
      const { widthPx, heightPx } = paperSize.value;
      const marginPx = mmToPx(form.marginMm);
      const size = kernel.getSize?.() ?? [0, 0];

      // 按出图分辨率反推渲染倍率：以更高像素比重绘，而不是把屏幕截图放大
      const exportScale = Math.min(EXPORT_LIMIT, Math.max(1, widthPx / Math.max(1, size[0])));
      const dataUrl = await kernel.toDataURL({ scale: exportScale });
      const mapImage = await loadImage(dataUrl);

      const box = computePrintBox({
        paperWidthPx: widthPx,
        paperHeightPx: heightPx,
        marginPx,
        cartoucheHeight: form.showCartouche ? CARTOUCHE_HEIGHT : 0,
      });
      const crop = coverCrop(mapImage.width, mapImage.height, box.boxW, box.boxH);
      const metersPerPixel = kernel.getMetersPerPixel?.() ?? 0;
      // 裁切后实际覆盖的屏幕宽度，除以渲染倍率换回 CSS 像素
      const croppedCssWidth = crop ? crop.sw / exportScale : 0;
      const denominator = computeScaleDenominator({
        metersPerPixel,
        croppedCssWidth,
        boxWidthPx: box.boxW,
      });
      const scaleText = formatScaleRatio(denominator);
      const metersPerPaperPx = croppedCssWidth
        ? (metersPerPixel * croppedCssWidth) / box.boxW
        : 0;

      const dateText = formatDate(new Date());
      const canvas = composePrintCanvas({
        paperWidthPx: widthPx,
        paperHeightPx: heightPx,
        marginPx,
        title: form.title || '图幅标题',
        mapImage,
        legendEntries: form.showLegend ? selectedLegendEntries.value : [],
        scaleBar: form.showScaleBar ? pickScaleBar(metersPerPaperPx) : null,
        scaleText,
        footerText: props.footerText,
        dateText,
        showNorthArrow: form.showNorthArrow,
        showCartouche: form.showCartouche,
        cartouche: {
          project: props.projectName || form.title,
          crs: props.crsText,
          date: dateText,
          note: '演示数据，不作为审批法定依据',
        },
      });

      previewUrl.value = canvas.toDataURL('image/png');
      resultScaleText.value = scaleText;
      emits('export', { title: form.title, url: previewUrl.value, scale: scaleText });
    } catch (err) {
      // 跨域瓦片会污染画布，导出会失败，这里给出可读提示
      error.value = err?.message || '出图失败';
    } finally {
      generating.value = false;
    }
  }

  function download() {
    if (!previewUrl.value) return;
    const link = document.createElement('a');
    link.href = previewUrl.value;
    link.download = `${form.title || '地图出图'}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  /** 打印：把成图塞进隐藏 iframe，用 @page 控制纸张与方向 */
  function printImage() {
    if (!previewUrl.value) return;

    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    Object.assign(frame.style, {
      position: 'fixed',
      right: '0',
      bottom: '0',
      width: '0',
      height: '0',
      border: '0',
    });
    document.body.appendChild(frame);

    const orientation = form.layout === 'portrait' ? 'portrait' : 'landscape';
    const doc = frame.contentDocument;
    doc.open();
    doc.write(
      `<html><head><style>@page{size:${form.paper} ${orientation};margin:0}` +
        `html,body{margin:0}img{width:100%;display:block}</style></head>` +
        `<body><img src="${previewUrl.value}" alt=""></body></html>`
    );
    doc.close();

    const trigger = () => {
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
      // 打印对话框是异步的，留出时间再回收 iframe
      setTimeout(() => frame.remove(), 1000);
    };
    const image = doc.querySelector('img');
    if (image && !image.complete) image.onload = trigger;
    else trigger();
  }

  function openPanel() {
    claimPanel(PANEL_ID, closePanel);
    panelOpen.value = true;
  }

  function closePanel() {
    releasePanel(PANEL_ID);
    panelOpen.value = false;
    emits('close');
  }

  onBeforeUnmount(() => {
    releasePanel(PANEL_ID);
    offViewChange?.();
    offViewChange = null;
  });

  defineExpose({ generatePreview });
</script>

<style scoped>
  .map-print {
    position: absolute;
    inset: 0;
    /* 层级高于其他挂件，出图面板打开时不被压住 */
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

  .print-trigger,
  .print-panel {
    position: absolute;
    pointer-events: auto;
  }

  .print-trigger {
    padding: 6px 12px;
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    background: #ffffff;
    font-size: 12px;
    color: #334155;
    cursor: pointer;
    box-shadow: 0 4px 12px rgba(15, 23, 42, 0.12);
  }

  .print-panel {
    width: min(268px, calc(100vw - 32px));
    max-height: calc(100% - 32px);
    overflow-y: auto;
    padding: 10px;
    border-radius: 10px;
    background: #ffffff;
    box-shadow: 0 6px 20px rgba(15, 23, 42, 0.16);
  }

  .print-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 8px;
  }

  .print-title {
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

  .field {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin-bottom: 8px;
  }

  .field-row {
    display: flex;
    gap: 8px;
  }

  .field-row .field {
    flex: 1 1 0;
  }

  .field-label {
    font-size: 11px;
    color: #64748b;
  }

  .text-input {
    width: 100%;
    box-sizing: border-box;
    padding: 4px 6px;
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    background: #ffffff;
    font-size: 12px;
    color: #0f172a;
    outline: none;
  }

  .text-input:focus {
    border-color: #38bdf8;
  }

  .check {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-bottom: 6px;
    font-size: 12px;
    color: #334155;
    cursor: pointer;
  }

  .check.small {
    font-size: 11px;
    margin-bottom: 2px;
  }

  .legend-items {
    max-height: 116px;
    overflow-y: auto;
    margin-bottom: 8px;
    padding: 6px;
    border: 1px solid #e2e8f0;
    border-radius: 6px;
  }

  .swatch {
    flex: 0 0 auto;
    width: 10px;
    height: 10px;
    border: 1px solid rgba(15, 23, 42, 0.14);
    border-radius: 2px;
  }

  .legend-text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .meta {
    margin: 8px 0;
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

  .actions {
    display: flex;
    gap: 6px;
    margin-bottom: 6px;
  }

  .print-btn {
    flex: 1 1 0;
    padding: 6px 8px;
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    background: #f8fafc;
    font-size: 12px;
    color: #334155;
    cursor: pointer;
  }

  .print-btn:hover:not(:disabled) {
    background: #f1f5f9;
  }

  .print-btn:disabled {
    color: #cbd5e1;
    cursor: not-allowed;
  }

  .print-btn.primary {
    border-color: #38bdf8;
    background: #f0f9ff;
    color: #0369a1;
  }

  .hint {
    margin: 4px 0 0;
    font-size: 11px;
    color: #94a3b8;
  }

  .error {
    margin: 4px 0 0;
    font-size: 11px;
    color: #dc2626;
  }

  .preview {
    margin-top: 8px;
    border: 1px solid #e2e8f0;
    border-radius: 6px;
    overflow: hidden;
  }

  .preview img {
    display: block;
    width: 100%;
  }
</style>
