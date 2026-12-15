<template>
  <div class="map-legend">
    <!-- 收起状态：只留一个入口按钮 -->
    <button
      v-if="!open"
      type="button"
      class="legend-trigger"
      :style="style"
      :aria-expanded="open"
      @click="toggle"
    >
      {{ title }}
    </button>

    <section v-else class="legend-panel" :style="style" role="region" aria-label="图例">
      <header class="legend-head">
        <span class="legend-title">{{ title }}</span>
        <button type="button" class="legend-close" title="收起" aria-label="收起图例" @click="toggle">
          ×
        </button>
      </header>

      <div class="legend-body" :style="{ maxHeight: `${maxHeight}px` }">
        <p v-if="isEmpty" class="legend-empty">暂无图例</p>

        <div v-for="(group, index) in visibleGroups" :key="index" class="legend-group">
          <p v-if="group.name" class="legend-group-name">{{ group.name }}</p>
          <LegendItem v-for="(entry, entryIndex) in group.entries" :key="entryIndex" :entry="entry" />
        </div>
      </div>
    </section>
  </div>
</template>

<script setup>
  import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import LegendItem from './LegendItem.vue';

  defineOptions({ name: 'com-widgets-legend' });

  const props = defineProps({
    /**
     * 图例分组：[{ name?: string, entries: [{ label, color?, imageUrl?, shape?, count? }] }]
     * 数据由调用方提供，组件不关心它来自分级设色还是服务端返回
     */
    groups: { type: Array, default: () => [] },
    title: { type: String, default: '图例' },
    defaultOpen: { type: Boolean, default: true },
    maxHeight: { type: Number, default: 320 },
    style: { type: Object, default: () => ({}) },
  });

  const emits = defineEmits(['toggle']);

  const open = ref(props.defaultOpen);
  watch(
    () => props.defaultOpen,
    (value) => {
      open.value = value;
    }
  );

  /** 过滤掉空分组，避免出现只有标题没有内容的区块 */
  const visibleGroups = computed(() => (props.groups ?? []).filter((group) => group?.entries?.length));
  const isEmpty = computed(() => visibleGroups.value.length === 0);

  function toggle() {
    open.value = !open.value;
    emits('toggle', open.value);
  }

  /** Esc 收起图例；输入框内的 Esc 不拦截 */
  function onKeydown(event) {
    if (event.key !== 'Escape' || !open.value) return;
    const tag = event.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    toggle();
  }

  onMounted(() => window.addEventListener('keydown', onKeydown));
  onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown));
</script>

<style scoped>
  .map-legend {
    display: inline-block;
  }

  .legend-trigger {
    padding: 6px 12px;
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    background: #ffffff;
    font-size: 12px;
    color: #334155;
    cursor: pointer;
    box-shadow: 0 4px 12px rgba(15, 23, 42, 0.12);
  }

  .legend-panel {
    width: 188px;
    border-radius: 10px;
    background: #ffffff;
    overflow: hidden;
    box-shadow: 0 6px 20px rgba(15, 23, 42, 0.12);
  }

  .legend-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 12px;
    background: #f5f6f7;
  }

  .legend-title {
    font-size: 12px;
    font-weight: 600;
    color: #0f172a;
  }

  .legend-close {
    padding: 0 2px;
    border: none;
    background: transparent;
    font-size: 14px;
    line-height: 1;
    color: #94a3b8;
    cursor: pointer;
  }

  .legend-close:hover {
    color: #475569;
  }

  .legend-body {
    padding: 10px 12px;
    overflow-y: auto;
  }

  .legend-group + .legend-group {
    margin-top: 10px;
    padding-top: 10px;
    border-top: 1px solid #e2e8f0;
  }

  .legend-group-name {
    margin: 0 0 6px;
    font-size: 12px;
    font-weight: 600;
    color: #64748b;
  }

  .legend-empty {
    margin: 0;
    padding: 12px 0;
    text-align: center;
    font-size: 12px;
    color: #94a3b8;
  }
</style>
