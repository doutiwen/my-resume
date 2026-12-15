<template>
  <div class="map-swipe" ref="rootRef">
    <div
      class="divider"
      :style="{ left: `${ratioPercent}%` }"
      role="separator"
      aria-orientation="vertical"
      aria-label="拖拽调整卷帘对比位置"
      @pointerdown="startDrag"
    >
      <span class="handle" title="拖动对比">
        <span class="arrow">‹</span>
        <span class="arrow">›</span>
      </span>
      <span class="badge">{{ ratioPercent }}%</span>
    </div>
  </div>
</template>

<script setup>
  import { computed, onBeforeUnmount, ref, watch } from 'vue';

  defineOptions({ name: 'com-map-swipe' });

  const props = defineProps({
    /** 渲染内核实例 */
    kernel: { type: Object, default: null },
    /** 显示在分割线左侧的图层 id */
    leftLayerId: { type: String, default: '' },
    /** 显示在分割线右侧的图层 id */
    rightLayerId: { type: String, default: '' },
    /** 初始分割位置（0~1） */
    defaultRatio: { type: Number, default: 0.5 },
  });

  const emits = defineEmits(['change', 'close']);

  const rootRef = ref(null);
  const ratio = ref(props.defaultRatio);

  const ratioPercent = computed(() => Math.round(ratio.value * 100));

  let dragging = false;

  /** 把当前比例同步给内核，左右两侧各裁一半 */
  function applyClips() {
    const kernel = props.kernel;
    if (!kernel?.setLayerClip) return;

    if (props.leftLayerId) {
      kernel.setLayerClip(props.leftLayerId, { side: 'left', ratio: ratio.value });
    }
    if (props.rightLayerId) {
      kernel.setLayerClip(props.rightLayerId, { side: 'right', ratio: ratio.value });
    }
  }

  function clearClips() {
    const kernel = props.kernel;
    if (!kernel?.setLayerClip) return;
    if (props.leftLayerId) kernel.setLayerClip(props.leftLayerId, null);
    if (props.rightLayerId) kernel.setLayerClip(props.rightLayerId, null);
  }

  function onPointerMove(event) {
    if (!dragging || !rootRef.value) return;
    const rect = rootRef.value.getBoundingClientRect();
    if (!rect.width) return;
    const next = (event.clientX - rect.left) / rect.width;
    ratio.value = Math.min(1, Math.max(0, next));
  }

  function stopDrag() {
    if (!dragging) return;
    dragging = false;
    window.removeEventListener('pointermove', onPointerMove);
  }

  function startDrag(event) {
    dragging = true;
    event.preventDefault();
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', stopDrag, { once: true });
  }

  function reset() {
    ratio.value = props.defaultRatio;
  }

  watch(
    [() => props.kernel, () => props.leftLayerId, () => props.rightLayerId],
    () => applyClips(),
    { immediate: true }
  );

  watch(ratio, () => {
    applyClips();
    emits('change', ratio.value);
  });

  onBeforeUnmount(() => {
    stopDrag();
    window.removeEventListener('pointermove', onPointerMove);
    clearClips();
  });

  defineExpose({ reset });
</script>

<style scoped>
  .map-swipe {
    position: absolute;
    inset: 0;
    /* 只让拖动手柄接收事件，避免挡住地图交互 */
    pointer-events: none;
    z-index: 8;
  }

  .divider {
    position: absolute;
    top: 0;
    bottom: 0;
    width: 2px;
    transform: translateX(-1px);
    background: rgba(15, 23, 42, 0.55);
    pointer-events: auto;
    cursor: ew-resize;
  }

  .handle {
    position: absolute;
    top: 50%;
    left: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 2px;
    width: 34px;
    height: 34px;
    transform: translate(-50%, -50%);
    border-radius: 50%;
    background: #ffffff;
    box-shadow: 0 4px 14px rgba(15, 23, 42, 0.25);
    font-size: 15px;
    line-height: 1;
    color: #334155;
    user-select: none;
  }

  .arrow {
    display: block;
  }

  .badge {
    position: absolute;
    top: 12px;
    left: 50%;
    transform: translateX(-50%);
    padding: 1px 6px;
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.7);
    font-size: 11px;
    line-height: 16px;
    color: #ffffff;
    white-space: nowrap;
    user-select: none;
  }
</style>
