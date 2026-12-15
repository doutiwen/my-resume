<template>
  <div class="map-zoom" :style="style">
    <button type="button" class="zoom-btn" title="放大" aria-label="放大" @click.stop="handle('in')">
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
        <path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
      </svg>
    </button>

    <button type="button" class="zoom-btn" title="缩小" aria-label="缩小" @click.stop="handle('out')">
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
        <path d="M5 12h14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
      </svg>
    </button>

    <button type="button" class="zoom-btn" title="全幅显示" aria-label="全幅显示" @click.stop="handle('fit')">
      <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
        <path
          d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"
          fill="none"
          stroke="currentColor"
          stroke-width="1.8"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    </button>

    <button
      v-if="showCompass"
      type="button"
      class="zoom-btn"
      title="复位指北"
      aria-label="复位指北"
      @click.stop="handle('north')"
    >
      <svg
        viewBox="0 0 24 24"
        width="16"
        height="16"
        aria-hidden="true"
        :style="{ transform: `rotate(${rotationDeg}deg)` }"
      >
        <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.4" />
        <path d="M12 6.5 L14.2 13 L12 11.6 L9.8 13 Z" fill="currentColor" />
      </svg>
    </button>
  </div>
</template>

<script setup>
  import { onBeforeUnmount, ref, watch } from 'vue';
  import { KernelEvent } from '../../kernel/index.js';

  defineOptions({ name: 'com-widgets-zoom' });

  const props = defineProps({
    /** 渲染内核实例（契约见 kernel/types.js） */
    kernel: { type: Object, default: null },
    /** 全幅显示用的经纬度范围；缺省时不响应全幅按钮 */
    extent: { type: Array, default: null },
    showCompass: { type: Boolean, default: true },
    style: { type: Object, default: () => ({}) },
  });

  const emits = defineEmits(['zoom']);

  const rotationDeg = ref(0);
  let offViewChange = null;

  /** 弧度转角度，供指南针图标旋转 */
  function toDegrees(radian) {
    return (radian * 180) / Math.PI;
  }

  /** 内核可能后置注入，这里做一次绑定与解绑 */
  function bindKernel(kernel) {
    offViewChange?.();
    offViewChange = null;
    if (!kernel?.on) {
      rotationDeg.value = 0;
      return;
    }

    rotationDeg.value = toDegrees(kernel.getRotation?.() ?? 0);
    // 旋转与缩放都会触发 viewchange，统一在这里同步指南针角度
    offViewChange = kernel.on(KernelEvent.VIEW_CHANGE, () => {
      rotationDeg.value = toDegrees(kernel.getRotation?.() ?? 0);
    });
  }

  watch(() => props.kernel, bindKernel, { immediate: true });

  onBeforeUnmount(() => {
    offViewChange?.();
    offViewChange = null;
  });

  function handle(action) {
    const kernel = props.kernel;
    if (!kernel) return;

    if (action === 'in') kernel.zoomBy(1);
    else if (action === 'out') kernel.zoomBy(-1);
    else if (action === 'fit' && props.extent) kernel.fitLonLatExtent(props.extent);
    else if (action === 'north') kernel.setRotation?.(0);

    emits('zoom', { action });
  }
</script>

<style scoped>
  .map-zoom {
    display: flex;
    flex-direction: column;
    gap: 1px;
    border-radius: 8px;
    overflow: hidden;
    box-shadow: 0 4px 12px rgba(15, 23, 42, 0.12);
  }

  .zoom-btn {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    padding: 0;
    border: none;
    background: #ffffff;
    color: #475569;
    cursor: pointer;
    transition: background-color 0.15s ease;
  }

  .zoom-btn:hover {
    background: #f1f5f9;
  }

  .zoom-btn:active {
    background: #e2e8f0;
  }

  .zoom-btn svg {
    display: block;
  }
</style>
