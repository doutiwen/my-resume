<template>
  <div class="map-legend">
    <!-- 收起状态：只留一个入口按钮，带色彩预览与档数角标 -->
    <button
      v-if="!open"
      type="button"
      class="legend-trigger"
      :style="style"
      :aria-expanded="open"
      :title="`展开${title}`"
      @click="toggle"
    >
      <span v-if="previewEntries.length" class="legend-trigger-swatches" aria-hidden="true">
        <i
          v-for="(entry, index) in previewEntries"
          :key="index"
          :style="{ backgroundColor: entry.color }"
        ></i>
      </span>
      <span>{{ title }}</span>
      <span v-if="totalEntries" class="legend-trigger-count">{{ totalEntries }}</span>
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
          <button
            v-if="group.name"
            type="button"
            class="legend-group-toggle"
            :aria-expanded="!closedGroups[index]"
            @click="toggleGroup(index)"
          >
            <span class="legend-group-name">{{ group.name }}</span>
            <span class="legend-group-count">{{ group.entries.length }}</span>
            <span :class="['legend-group-arrow', { 'is-closed': closedGroups[index] }]">▾</span>
          </button>
          <div v-show="!closedGroups[index]" class="legend-group-body">
            <LegendItem
              v-for="(entry, entryIndex) in group.entries"
              :key="entryIndex"
              :entry="entry"
            />
          </div>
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
  const totalEntries = computed(() =>
    visibleGroups.value.reduce((sum, group) => sum + group.entries.length, 0)
  );
  /** 收起按钮上的色彩预览：只取前 5 个带颜色的图例项 */
  const previewEntries = computed(() =>
    visibleGroups.value
      .flatMap((group) => group.entries)
      .filter((entry) => entry?.color)
      .slice(0, 5)
  );
  /** 分组折叠状态：键为分组下标 */
  const closedGroups = ref({});
  function toggleGroup(index) {
    closedGroups.value = { ...closedGroups.value, [index]: !closedGroups.value[index] };
  }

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

  .legend-trigger:hover {
    background: #f8fafc;
  }

  .legend-trigger-swatches {
    display: flex;
    align-items: center;
  }

  .legend-trigger-swatches i {
    display: block;
    width: 8px;
    height: 8px;
    margin-left: -2px;
    border: 1px solid #ffffff;
    border-radius: 50%;
    box-shadow: 0 0 0 1px rgba(15, 23, 42, 0.12);
  }

  .legend-trigger-swatches i:first-child {
    margin-left: 0;
  }

  .legend-trigger-count {
    min-width: 14px;
    padding: 0 4px;
    border-radius: 999px;
    background: #e2e8f0;
    font-size: 10px;
    line-height: 14px;
    color: #475569;
    text-align: center;
    font-variant-numeric: tabular-nums;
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

  .legend-group-toggle {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    padding: 0 0 6px;
    border: none;
    background: transparent;
    cursor: pointer;
    text-align: left;
  }

  .legend-group-name {
    flex: 1 1 auto;
    margin: 0;
    font-size: 12px;
    font-weight: 600;
    color: #64748b;
  }

  .legend-group-count {
    padding: 0 5px;
    border-radius: 999px;
    background: #f1f5f9;
    font-size: 10px;
    line-height: 14px;
    color: #64748b;
  }

  .legend-group-arrow {
    font-size: 10px;
    color: #94a3b8;
    transition: transform 0.15s ease;
  }

  .legend-group-arrow.is-closed {
    transform: rotate(-90deg);
  }

  .legend-empty {
    margin: 0;
    padding: 12px 0;
    text-align: center;
    font-size: 12px;
    color: #94a3b8;
  }
</style>
