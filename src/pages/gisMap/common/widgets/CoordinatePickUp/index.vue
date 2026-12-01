<template>
  <div class="coordinate-pick">
    <button type="button" :class="['trigger', active && 'is-active']" :style="style" @click="toggle">
      <slot name="icon">
        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
          <path
            d="M4 12V5a1 1 0 0 1 1-1h7M20 12v7a1 1 0 0 1-1 1h-7"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            stroke-linecap="round"
          />
          <circle cx="12" cy="12" r="2.4" fill="none" stroke="currentColor" stroke-width="1.6" />
        </svg>
      </slot>
      <span class="trigger-name">{{ title }}</span>
    </button>

    <div v-if="hasPosition" :class="['panel', { 'is-compact': !expandStatus }]">
      <header class="panel-head">
        <span class="panel-title">坐标拾取</span>
        <button type="button" class="close-btn" title="关闭" @click="close">×</button>
      </header>

      <div class="panel-body">
        <div class="field">
          <span class="field-label">经度</span>
          <input class="input" readonly :value="lonText" />
        </div>
        <div class="field">
          <span class="field-label">纬度</span>
          <input class="input" readonly :value="latText" />
        </div>
        <p class="hint">在地图上点击即可拾取坐标</p>
      </div>
    </div>
  </div>
</template>

<script setup>
  import { computed, onBeforeUnmount, ref, watch } from 'vue';
  import { KernelEvent } from '../../kernel/index.js';

  defineOptions({ name: 'com-widgets-coordinate-pickup' });

  const props = defineProps({
    /** 渲染内核实例 */
    kernel: { type: Object, default: null },
    title: { type: String, default: '坐标拾取' },
    /** 工具栏是否展开，收起时面板需要贴边 */
    expandStatus: { type: Boolean, default: true },
    style: { type: Object, default: () => ({}) },
  });

  const emits = defineEmits(['pick', 'close']);

  const active = ref(false);
  /** 拾取到的经纬度；null 表示尚未拾取 */
  const position = ref(null);

  let offClick = null;

  const hasPosition = computed(() => Boolean(position.value));
  const lonText = computed(() =>
    position.value ? position.value[0].toFixed(6) : ''
  );
  const latText = computed(() =>
    position.value ? position.value[1].toFixed(6) : ''
  );

  /** 激活时挂上地图点击；关闭或内核重建时同步解绑 */
  function bindClick(kernel, isActive) {
    offClick?.();
    offClick = null;
    if (!kernel || !isActive) return;

    offClick = kernel.on(KernelEvent.CLICK, (event) => {
      const lonLat = kernel.screenToLonLat(event.pixel);
      if (!lonLat) return;
      position.value = lonLat;
      emits('pick', lonLat);
    });
  }

  watch(
    [() => props.kernel, active],
    ([kernel, isActive]) => bindClick(kernel, isActive),
    { immediate: true }
  );

  function toggle() {
    active.value = !active.value;
    if (!active.value) {
      position.value = null;
      emits('close');
    }
  }

  function close() {
    active.value = false;
    position.value = null;
    emits('close');
  }

  /** 供父组件（如工具栏）统一清理 */
  function onClear() {
    position.value = null;
  }

  onBeforeUnmount(() => {
    offClick?.();
    offClick = null;
  });

  defineExpose({ onClear, close });
</script>

<style scoped>
  .coordinate-pick {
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

  .trigger.is-active {
    border-color: #0fdc78;
    color: #047857;
  }

  .panel {
    position: absolute;
    top: 40px;
    left: 0;
    z-index: 20;
    width: 208px;
    border-radius: 10px;
    background: #ffffff;
    box-shadow: 0 8px 28px rgba(15, 23, 42, 0.18);
  }

  .panel.is-compact {
    top: 36px;
  }

  .panel-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 10px;
    background: #f5f6f7;
    border-radius: 10px 10px 0 0;
  }

  .panel-title {
    font-size: 12px;
    font-weight: 600;
    color: #0f172a;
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
    border: 1px solid #e2e8f0;
    border-radius: 6px;
    background: #f8fafc;
    font-size: 12px;
    color: #0f172a;
    font-variant-numeric: tabular-nums;
  }

  .hint {
    margin: 8px 0 0;
    font-size: 11px;
    color: #94a3b8;
  }
</style>
