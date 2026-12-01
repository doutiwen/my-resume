<template>
  <div class="tool-kit" :class="{ 'is-collapsed': collapsed }">
    <button type="button" class="collapse-btn" :title="collapsed ? '展开工具' : '收起工具'" @click="toggleCollapse">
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

      <button type="button" class="tool-btn danger" title="清除绘制结果" @click="clearSketch">
        <span class="tool-label">清除</span>
      </button>

      <!-- 其他控件（坐标定位、拾取等）由外部通过插槽注入 -->
      <slot />
    </div>
  </div>
</template>

<script setup>
  import { onBeforeUnmount, ref, watch } from 'vue';
  import { LayerGroupType, LayerKind } from '../kernel/index.js';
  import { DRAW_TOOLS, createDrawTool } from './Draw/index.js';

  defineOptions({ name: 'com-tool-kit' });

  const SKETCH_LAYER_ID = 'tooltik:sketch';

  const props = defineProps({
    /** 渲染内核实例 */
    kernel: { type: Object, default: null },
    /** 初始是否收起 */
    defaultCollapsed: { type: Boolean, default: false },
    style: { type: Object, default: () => ({}) },
  });

  const emits = defineEmits(['drawComplete', 'activate']);

  const collapsed = ref(props.defaultCollapsed);
  const activeTool = ref(null);

  let drawTool = null;

  /** 草图图层：绘制结果实时写入这里 */
  function ensureSketchLayer() {
    const kernel = props.kernel;
    if (!kernel) return;

    kernel.removeLayer(SKETCH_LAYER_ID);
    kernel.addLayer({
      id: SKETCH_LAYER_ID,
      kind: LayerKind.VECTOR,
      groupType: LayerGroupType.SKETCH,
      features: [],
      style: {
        fillColor: 'rgba(15, 220, 120, 0.20)',
        strokeColor: '#0fdc78',
        strokeWidth: 2,
        pointColor: '#0fdc78',
        pointRadius: 5,
      },
    });
  }

  function bindKernel(kernel) {
    drawTool?.destroy();
    drawTool = null;
    activeTool.value = null;

    if (!kernel) return;

    ensureSketchLayer();
    drawTool = createDrawTool({ kernel, layerId: SKETCH_LAYER_ID });
    drawTool.on('complete', (payload) => {
      emits('drawComplete', payload);
    });
  }

  watch(() => props.kernel, bindKernel, { immediate: true });

  function toggleCollapse() {
    collapsed.value = !collapsed.value;
  }

  /** 再次点击同一个工具表示结束绘制 */
  function useDrawTool(code) {
    if (!drawTool) return;
    if (activeTool.value === code) {
      drawTool.deactivate();
      activeTool.value = null;
      return;
    }
    drawTool.activate(code);
    activeTool.value = code;
    emits('activate', { type: code });
  }

  function clearSketch() {
    drawTool?.deactivate();
    activeTool.value = null;
    ensureSketchLayer();
  }

  onBeforeUnmount(() => {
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

  .tool-label {
    line-height: 16px;
  }
</style>
