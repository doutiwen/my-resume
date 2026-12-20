<template>
  <div ref="rootRef" :class="['basemap-control', { 'is-inline': inline }]" :style="style">
    <!-- 收起态：当前底图 + 堆叠阴影 -->
    <div class="stack">
      <span
        v-for="index in shadowCount"
        :key="index"
        class="stack-shadow"
        :style="shadowStyle(index)"
      ></span>

      <button
        type="button"
        class="current"
        :title="currentItem?.label || '底图'"
        :aria-expanded="expanded"
        aria-haspopup="true"
        @click="toggle"
      >
        <img v-if="currentItem?.thumbnail" :src="currentItem.thumbnail" alt="" />
        <span v-else class="swatch" :style="{ background: currentItem?.color || '#e2e8f0' }"></span>
        <span class="name">{{ currentItem?.label || '底图' }}</span>
        <span v-if="inline" class="caret" aria-hidden="true">▾</span>
      </button>
    </div>

    <!-- 展开态：候选底图 + 子底图 + 开关 -->
    <div v-if="expanded" class="panel" role="group" aria-label="底图选择">
      <button
        v-for="item in items"
        :key="item.id"
        type="button"
        :class="['option', item.id === currentId && 'is-active']"
        @click.stop="selectBaseMap(item)"
      >
        <img v-if="item.thumbnail" :src="item.thumbnail" alt="" />
        <span v-else class="swatch" :style="{ background: item.color || '#e2e8f0' }"></span>
        <span class="name">{{ item.label }}</span>
      </button>

      <!-- 同一个底图的多个子项（精度、年份等） -->
      <div v-if="childOptions.length > 1" class="sub-list">
        <button
          v-for="child in childOptions"
          :key="child.id"
          type="button"
          :class="['sub-option', child.id === currentChildId && 'is-active']"
          @click.stop="selectChild(child)"
        >
          {{ child.label }}
        </button>
      </div>

      <div class="switches">
        <label v-if="hasNote" class="switch">
          <input type="checkbox" :checked="noteVisible" @change="onNoteVisibleChange" />
          <span>显示注记</span>
        </label>
        <label class="switch">
          <input type="checkbox" :checked="baseVisible" @change="onBaseVisibleChange" />
          <span>显示底图</span>
        </label>
      </div>
    </div>
  </div>
</template>

<script setup>
  import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import { LayerGroupType, resolveLegacyType } from '../../kernel/index.js';

  defineOptions({ name: 'com-basemap-control' });

  const props = defineProps({
    /** 渲染内核实例 */
    kernel: { type: Object, default: null },
    /**
     * 底图配置树：
     * [{ id, label, type?, url?, thumbnail?, color?, children: [{ id, label, type, url, isNote? }] }]
     */
    data: { type: Array, default: () => [] },
    /** 初始选中的底图 id */
    activeId: { type: [String, Number], default: null },
    /** 初始选中的子底图 id */
    initChildId: { type: [String, Number], default: null },
    /** 底图是否可见 */
    baseVisible: { type: Boolean, default: true },
    /** 内联模式：作为右上控制卡中的一行使用，弹层向下展开 */
    inline: { type: Boolean, default: false },
    style: { type: Object, default: () => ({}) },
  });

  const emits = defineEmits(['change', 'childChange', 'noteChange', 'visibleChange']);

  const expanded = ref(false);
  const rootRef = ref(null);
  const currentId = ref(props.activeId ?? props.data?.[0]?.id ?? null);
  const currentChildId = ref(props.initChildId ?? null);
  const baseVisible = ref(props.baseVisible);
  const noteVisible = ref(true);

  /** 已挂到内核上的图层 id；非响应式，避免无意义的重渲染 */
  let loadedLayerIds = [];

  /** 外部（如地球视图的底图切换）同步底图时，重新挂载二维底图 */
  watch(
    () => props.activeId,
    (id) => {
      if (id == null || id === currentId.value) return;
      const item = (props.data ?? []).find((entry) => entry.id === id);
      if (!item) return;
      currentId.value = item.id;
      currentChildId.value = null;
      applyBaseMap();
    }
  );

  const items = computed(() => props.data ?? []);

  const currentItem = computed(
    () => items.value.find((item) => item.id === currentId.value) ?? null
  );

  /** 子底图：children 里排除注记层 */
  const childOptions = computed(() =>
    (currentItem.value?.children ?? []).filter((child) => !child.isNote)
  );

  const hasNote = computed(() =>
    (currentItem.value?.children ?? []).some((child) => child.isNote)
  );

  const shadowCount = computed(() => Math.max(0, Math.min(items.value.length - 1, 2)));

  /** 堆叠阴影的偏移与透明度 */
  function shadowStyle(index) {
    return {
      left: `${-index * 3}px`,
      height: `${64 - index * 2}px`,
      opacity: 0.42 - (index - 1) * 0.18,
    };
  }

  /** 旧图层类型 → 新契约的图层描述 */
  function toLayerSpec(entry) {
    const legacy = resolveLegacyType(entry.type);
    if (!legacy || legacy.kind === 'unsupported') return null;

    return {
      kind: legacy.kind,
      sourceType: legacy.sourceType,
      url: entry.url,
      // 卫星影像等底图会声明自己的原生投影
      projection: entry.projection,
      // 演示用的 data URL 不能带 crossOrigin；在线影像需要 anonymous
      crossOrigin: entry.crossOrigin === undefined ? null : entry.crossOrigin,
    };
  }

  function removeLoaded() {
    for (const id of loadedLayerIds) props.kernel?.removeLayer(id);
    loadedLayerIds = [];
  }

  /** 按当前选择重建底图与注记图层 */
  function applyBaseMap() {
    const kernel = props.kernel;
    if (!kernel) return;

    removeLoaded();

    const item = currentItem.value;
    if (!item) return;

    const targets = [];

    // 基础图层：自身带 url 就用自身，否则取选中的子底图
    if (item.type && item.url) {
      targets.push({ entry: item, groupType: LayerGroupType.BASE });
    } else {
      const target =
        childOptions.value.find((child) => child.id === currentChildId.value) ??
        childOptions.value[0];
      if (target?.url) targets.push({ entry: target, groupType: LayerGroupType.BASE });
    }

    // 注记图层：所有 isNote 的 children
    for (const note of item.children ?? []) {
      if (note.isNote && note.url) targets.push({ entry: note, groupType: LayerGroupType.TOP });
    }

    for (const { entry, groupType } of targets) {
      const spec = toLayerSpec(entry);
      if (!spec) continue;

      const isBase = groupType === LayerGroupType.BASE;
      const id = `${isBase ? 'base' : 'note'}:${entry.id}`;

      kernel.addLayer({
        ...spec,
        id,
        groupType,
        zIndex: isBase ? 0 : 300,
        visible: isBase ? baseVisible.value : noteVisible.value,
      });
      loadedLayerIds.push(id);
    }
  }

  /** 切换可见性时只调内核，不重建图层 */
  function setGroupVisible(prefix, visible) {
    for (const id of loadedLayerIds) {
      if (id.startsWith(prefix)) props.kernel?.setLayerVisible(id, visible);
    }
  }

  function toggle() {
    expanded.value = !expanded.value;
  }

  function selectBaseMap(item) {
    if (item.id === currentId.value) {
      expanded.value = false;
      return;
    }
    currentId.value = item.id;
    // 换底图后子项需要重新选择，交给 applyBaseMap 取默认值
    currentChildId.value = null;
    emits('change', item);
  }

  function selectChild(child) {
    currentChildId.value = child.id;
    emits('childChange', child);
  }

  function onNoteVisibleChange(event) {
    noteVisible.value = event.target.checked;
    setGroupVisible('note:', noteVisible.value);
    emits('noteChange', noteVisible.value);
  }

  function onBaseVisibleChange(event) {
    baseVisible.value = event.target.checked;
    setGroupVisible('base:', baseVisible.value);
    emits('visibleChange', baseVisible.value);
  }

  watch(() => props.kernel, applyBaseMap, { immediate: true });
  watch(items, applyBaseMap);
  watch(currentId, applyBaseMap);
  watch(currentChildId, applyBaseMap);

  /** 点击面板外部时收起；触屏没有 hover，也走这套 */
  function onDocumentPointerDown(event) {
    if (!expanded.value) return;
    if (rootRef.value && !rootRef.value.contains(event.target)) expanded.value = false;
  }

  /** Esc 收起底图面板 */
  function onKeydown(event) {
    if (event.key !== 'Escape' || !expanded.value) return;
    const tag = event.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    expanded.value = false;
  }

  onMounted(() => {
    document.addEventListener('pointerdown', onDocumentPointerDown, true);
    window.addEventListener('keydown', onKeydown);
  });

  onBeforeUnmount(() => {
    document.removeEventListener('pointerdown', onDocumentPointerDown, true);
    window.removeEventListener('keydown', onKeydown);
    removeLoaded();
  });
</script>

<style scoped>
  .basemap-control {
    display: inline-block;
    user-select: none;
  }

  /* 内联到控制卡：与外层 150px 按钮等宽，弹层向下展开 */
  .basemap-control.is-inline {
    position: relative;
    display: block;
    width: 150px;
  }

  .basemap-control.is-inline .stack-shadow {
    display: none;
  }

  .basemap-control.is-inline .current {
    flex-direction: row;
    justify-content: flex-start;
    gap: 8px;
    width: 100%;
    padding: 4px 8px;
  }

  .basemap-control.is-inline .current img,
  .basemap-control.is-inline .current .swatch {
    flex: 0 0 auto;
    width: 36px;
    height: 24px;
  }

  .basemap-control.is-inline .name {
    flex: 1 1 auto;
    overflow: hidden;
    font-size: 12px;
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .basemap-control.is-inline .caret {
    flex: 0 0 auto;
    font-size: 10px;
    color: #94a3b8;
  }

  .basemap-control.is-inline .panel {
    top: calc(100% + 6px);
    right: 0;
    bottom: auto;
    width: 200px;
  }

  .stack {
    position: relative;
  }

  .stack-shadow {
    position: absolute;
    top: 50%;
    width: 100%;
    transform: translateY(-50%);
    border-radius: 8px;
    background: #ffffff;
    box-shadow: 0 2px 10px rgba(15, 23, 42, 0.12);
    pointer-events: none;
  }

  .current {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
    width: 64px;
    padding: 4px;
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    background: #ffffff;
    cursor: pointer;
    box-shadow: 0 4px 12px rgba(15, 23, 42, 0.12);
  }

  .current img,
  .swatch {
    display: block;
    width: 56px;
    height: 40px;
    border-radius: 4px;
    object-fit: cover;
  }

  .name {
    font-size: 11px;
    line-height: 14px;
    color: #475569;
  }

  .panel {
    position: absolute;
    right: 0;
    bottom: 0;
    z-index: 2;
    width: 168px;
    padding: 8px;
    border-radius: 10px;
    background: #ffffff;
    box-shadow: 0 8px 24px rgba(15, 23, 42, 0.16);
  }

  .option {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 4px;
    border: 1px solid transparent;
    border-radius: 6px;
    background: transparent;
    cursor: pointer;
    text-align: left;
  }

  .option + .option {
    margin-top: 2px;
  }

  .option:hover {
    background: #f1f5f9;
  }

  .option.is-active {
    border-color: #0fdc78;
    background: #f0fdf7;
  }

  .option img,
  .option .swatch {
    width: 36px;
    height: 26px;
  }

  .option .name {
    font-size: 12px;
    color: #334155;
  }

  .sub-list {
    display: flex;
    gap: 4px;
    margin-top: 8px;
    padding-top: 8px;
    border-top: 1px solid #e2e8f0;
  }

  .sub-option {
    flex: 1 1 0;
    padding: 3px 6px;
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    background: #ffffff;
    font-size: 11px;
    color: #475569;
    cursor: pointer;
  }

  .sub-option.is-active {
    border-color: #0fdc78;
    background: #f0fdf7;
    color: #047857;
  }

  .switches {
    margin-top: 8px;
    padding-top: 8px;
    border-top: 1px solid #e2e8f0;
  }

  .switch {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 11px;
    color: #475569;
    cursor: pointer;
  }

  .switch + .switch {
    margin-top: 4px;
  }

  .switch input {
    width: 12px;
    height: 12px;
    accent-color: #0fdc78;
    cursor: pointer;
  }
</style>
