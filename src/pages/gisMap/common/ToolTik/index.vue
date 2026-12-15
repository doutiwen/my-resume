<template>
  <div class="tool-kit" :class="{ 'is-collapsed': collapsed }">
    <button
      type="button"
      class="collapse-btn"
      :title="collapsed ? '展开工具' : '收起工具'"
      :aria-label="collapsed ? '展开工具' : '收起工具'"
      :aria-expanded="!collapsed"
      @click="toggleCollapse"
    >
      {{ collapsed ? '›' : '‹' }}
    </button>

    <div v-if="!collapsed" class="tool-body">
      <button
        v-for="tool in DRAW_TOOLS"
        :key="tool.code"
        type="button"
        :class="['tool-btn', activeTool === tool.code && 'is-active']"
        :title="`绘制${tool.label}`"
        @click="useDrawTool(tool.code)"
      >
        <span class="tool-label">{{ tool.label }}</span>
      </button>

      <button
        v-if="activeTool"
        type="button"
        class="tool-btn stop"
        title="退出绘制并放弃未完成图形（Esc 同效；在地图上右键可保留）"
        @click="stopActive"
      >
        <span class="tool-label">结束</span>
      </button>

      <button type="button" class="tool-btn danger" title="清除绘制结果" @click="clearSketch">
        <span class="tool-label">清除</span>
      </button>

      <!-- 其他控件（坐标定位、拾取等）由外部通过插槽注入 -->
      <slot />
    </div>

    <!-- 绘制中的操作说明：贴在绘制栏右侧，不改变工具按钮的位置与宽度 -->
    <aside v-if="activeTool && !collapsed" class="draw-tip">
      <p class="draw-tip__title">正在绘制：{{ activeLabel }}</p>
      <p class="draw-tip__desc">{{ activeHint }}</p>
      <p class="draw-tip__exit">
        右键：结束并保留当前图形<br />
        「结束」/ Esc：退出并放弃未完成图形
      </p>
    </aside>

    <p v-if="notice" class="draw-notice">{{ notice }}</p>
  </div>
</template>

<script setup>
  import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import { LayerGroupType, LayerKind } from '../kernel/index.js';
  import { DRAW_TOOLS, ToolCode, createDrawTool } from './Draw/index.js';
  import { activateTool, releaseTool } from '../toolRegistry.js';

  defineOptions({ name: 'com-tool-kit' });

  const SKETCH_LAYER_ID = 'tooltik:sketch';

  /** 工具栏内部的互斥标识 */
  function toolId(code) {
    return `sketch:${code}`;
  }

  /** 各绘制类型的操作提示 */
  const TOOL_HINTS = {
    [ToolCode.POINT]: '单击地图放置点',
    [ToolCode.LINE]: '单击加点，双击完成本次',
    [ToolCode.POLYGON]: '单击加点，双击完成本次',
    [ToolCode.CIRCLE]: '按住左键拖拽绘制圆',
    [ToolCode.RECTANGLE]: '按住左键拖拽绘制矩形',
  };

  const props = defineProps({
    /** 渲染内核实例 */
    kernel: { type: Object, default: null },
    /** 初始是否收起 */
    defaultCollapsed: { type: Boolean, default: false },
    style: { type: Object, default: () => ({}) },
  });

  const emits = defineEmits(['drawComplete', 'activate', 'clear']);

  const collapsed = ref(props.defaultCollapsed);
  const activeTool = ref(null);

  const activeLabel = computed(
    () => DRAW_TOOLS.find((tool) => tool.code === activeTool.value)?.label ?? ''
  );
  const activeHint = computed(() => TOOL_HINTS[activeTool.value] ?? '');

  const notice = ref('');
  let noticeTimer = null;

  function showNotice(text) {
    notice.value = text;
    if (noticeTimer) clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => {
      notice.value = '';
      noticeTimer = null;
    }, 2200);
  }

  let drawTool = null;
  let offContextMenu = null;
  /** 已完成的草图（经纬度 GeoJSON），切投影重建内核后据此重绘 */
  let sketchFeatures = [];
  let sketchSeq = 0;

  /** 草图图层：绘制结果实时写入这里 */
  function ensureSketchLayer() {
    const kernel = props.kernel;
    if (!kernel) return;

    kernel.removeLayer(SKETCH_LAYER_ID);
    kernel.addLayer({
      id: SKETCH_LAYER_ID,
      kind: LayerKind.VECTOR,
      groupType: LayerGroupType.SKETCH,
      features: sketchFeatures.map((item) => ({ ...item })),
      style: {
        // 蓝色与分级设色的绿色底、分析结果的红色面区分明显
        fillColor: 'rgba(37, 99, 235, 0.16)',
        strokeColor: '#2563eb',
        strokeWidth: 2,
        pointColor: '#2563eb',
        pointRadius: 5,
        pointStrokeColor: '#ffffff',
      },
    });
  }

  function bindKernel(kernel) {
    offContextMenu?.();
    offContextMenu = null;
    releaseActive();
    drawTool?.destroy();
    drawTool = null;

    if (!kernel) return;

    ensureSketchLayer();
    drawTool = createDrawTool({ kernel, layerId: SKETCH_LAYER_ID });
    drawTool.on('complete', (payload) => {
      // 保留已完成的几何，投影切换重建内核后能原样重绘
      if (payload?.geometry) {
        sketchSeq += 1;
        sketchFeatures.push({ id: `sketch-feature-${sketchSeq}`, geometry: payload.geometry });
      }
      emits('drawComplete', payload);
    });
    // 右键结束绘制：左键仍负责落点 / 加点，两者互不冲突
    offContextMenu = kernel.on('contextmenu', onContextMenu);
  }

  watch(() => props.kernel, bindKernel, { immediate: true });

  function toggleCollapse() {
    // 收起后按钮不可见，若仍在绘制就没有地方可点，必须先结束当前绘制
    if (!collapsed.value) stopActive();
    collapsed.value = !collapsed.value;
  }

  /** 释放互斥占用并清空当前工具 */
  function releaseActive() {
    if (activeTool.value) releaseTool(toolId(activeTool.value));
    activeTool.value = null;
  }

  /** 退出并放弃当前未完成的草图：「结束」按钮、Esc、收起工具栏、切换工具 */
  function stopActive() {
    releaseActive();
    drawTool?.deactivate();
    // 退出绘制后恢复默认光标
    props.kernel?.setCursor?.('');
  }

  /** 右键：结束并保留当前已画图形 */
  function finishAndStop() {
    const status = drawTool?.finish() ?? 'empty';
    stopActive();
    // 点数不足时图形无法成立，给一句明确反馈
    if (status === 'invalid') showNotice('点数不足，已放弃本次图形');
  }

  /** 再次点击同一个工具表示结束绘制 */
  function useDrawTool(code) {
    if (!drawTool) return;
    if (activeTool.value === code) {
      stopActive();
      return;
    }
    // 其他工具（测量、标注）会先被停用，保证一次点击只落一份几何
    activateTool(toolId(code), stopActive);
    drawTool.activate(code);
    activeTool.value = code;
    // 绘制时用十字光标，给用户明确的落点反馈
    props.kernel?.setCursor?.('crosshair');
    emits('activate', { type: code });
  }

  function clearSketch() {
    stopActive();
    sketchFeatures = [];
    sketchSeq = 0;
    ensureSketchLayer();
    emits('clear');
  }

  /** Esc 结束绘制；输入框内的 Esc 留给输入框自己处理 */
  function onKeydown(event) {
    if (event.key !== 'Escape' || !activeTool.value) return;
    const tag = event.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    // 绘制优先消费 Esc，避免同时触发页面的「关闭浮层」
    event.stopImmediatePropagation();
    stopActive();
  }

  /** 地图上右键结束绘制并保留图形，同时拦掉浏览器右键菜单 */
  function onContextMenu(event) {
    if (!activeTool.value) return;
    event?.preventDefault?.();
    finishAndStop();
  }

  onMounted(() => window.addEventListener('keydown', onKeydown));

  onBeforeUnmount(() => {
    window.removeEventListener('keydown', onKeydown);
    if (noticeTimer) {
      clearTimeout(noticeTimer);
      noticeTimer = null;
    }
    releaseActive();
    offContextMenu?.();
    offContextMenu = null;
    drawTool?.destroy();
    drawTool = null;
  });

  defineExpose({ clearSketch, DRAW_TOOLS });
</script>

<style scoped>
  .tool-kit {
    display: flex;
    align-items: flex-start;
    gap: 6px;
    position: relative;
  }

  .collapse-btn {
    width: 22px;
    height: 32px;
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    background: #ffffff;
    font-size: 13px;
    line-height: 1;
    color: #64748b;
    cursor: pointer;
    box-shadow: 0 4px 12px rgba(15, 23, 42, 0.12);
  }

  .collapse-btn:hover {
    background: #f1f5f9;
  }

  .tool-body {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 4px;
    border-radius: 10px;
    background: #ffffff;
    box-shadow: 0 6px 20px rgba(15, 23, 42, 0.12);
  }

  .tool-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    min-width: 52px;
    padding: 5px 8px;
    border: 1px solid transparent;
    border-radius: 6px;
    background: #f8fafc;
    font-size: 12px;
    color: #334155;
    cursor: pointer;
  }

  .tool-btn:hover {
    background: #f1f5f9;
  }

  .tool-btn.is-active {
    border-color: #0fdc78;
    background: #f0fdf7;
    color: #047857;
    font-weight: 600;
  }

  .tool-btn.danger {
    color: #b91c1c;
    background: #fef2f2;
  }

  .tool-btn.stop {
    border-color: #0fdc78;
    background: #f0fdf7;
    color: #047857;
    font-weight: 600;
  }

  .tool-label {
    line-height: 16px;
  }

  .draw-tip {
    position: absolute;
    top: 0;
    left: calc(100% + 10px);
    width: 172px;
    padding: 8px 10px;
    border-radius: 8px;
    background: #ffffff;
    box-shadow: 0 6px 20px rgba(15, 23, 42, 0.16);
    /* 只做提示，不拦截地图上的绘制操作 */
    pointer-events: none;
  }

  .draw-tip__title {
    margin: 0;
    font-size: 12px;
    font-weight: 600;
    color: #047857;
  }

  .draw-tip__desc {
    margin: 4px 0 0;
    font-size: 11px;
    line-height: 16px;
    color: #334155;
  }

  .draw-tip__exit {
    margin: 4px 0 0;
    font-size: 11px;
    line-height: 16px;
    color: #94a3b8;
  }

  .draw-notice {
    position: absolute;
    top: 0;
    left: calc(100% + 10px);
    margin: 0;
    padding: 6px 10px;
    border: 1px solid #fcd34d;
    border-radius: 8px;
    background: #fffbeb;
    font-size: 11px;
    line-height: 16px;
    color: #b45309;
    white-space: nowrap;
    box-shadow: 0 6px 20px rgba(15, 23, 42, 0.16);
    pointer-events: none;
  }
</style>
