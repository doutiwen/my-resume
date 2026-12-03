<template>
  <aside class="palette" data-tour="palette">
    <div class="palette__search">
      <el-input v-model="keyword" size="small" placeholder="搜索组件" clearable />
    </div>
    <div class="palette__list">
      <div v-for="group in visibleGroups" :key="group" class="group">
        <div class="group__title">{{ GROUP_LABEL[group] }}</div>
        <div class="group__items">
          <div
            v-for="item in itemsOf(group)"
            :key="item.type"
            class="item"
            draggable="true"
            :title="`${item.type}（点击添加到选中容器，或拖拽到画布）`"
            @click="emit('add', item.type)"
            @dragstart="onDragStart($event, item)"
            @dragend="onDragEnd"
          >
            <span class="item__name">{{ item.title }}</span>
            <span class="item__type">{{ item.type }}</span>
          </div>
        </div>
      </div>
      <p v-if="!visibleGroups.length" class="palette__empty">没有匹配的组件</p>
    </div>
  </aside>
</template>

<script setup>
import { computed, ref } from 'vue';
import { GROUP_LABEL } from '../core/index.js';
import { DND_MIME } from './dnd';
import { dndState } from './dnd-state';

const props = defineProps({
  registry: { type: Object, required: true },
});
const emit = defineEmits(['add']);

const keyword = ref('');

// 根组件不参与拖拽
const available = computed(() => props.registry.list().filter((item) => !item.root));

const visibleGroups = computed(() =>
  props.registry
    .groups()
    .filter((group) => itemsOf(group).length > 0),
);

function itemsOf(group) {
  const key = keyword.value.trim().toLowerCase();
  return available.value.filter((item) => {
    if (item.group !== group) return false;
    if (!key) return true;
    return (
      item.title.toLowerCase().includes(key) || item.type.toLowerCase().includes(key)
    );
  });
}

function onDragStart(event, manifest) {
  dndState.type = manifest.type;
  event.dataTransfer.effectAllowed = 'copy';
  // 同时写入 dataTransfer，兼容不支持模块状态的场景
  event.dataTransfer.setData(DND_MIME, manifest.type);
}

function onDragEnd() {
  dndState.type = '';
}
</script>

<style scoped>
.palette {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}
.palette__search {
  padding: 12px;
  border-bottom: 1px solid #e4e8ee;
}
.palette__list {
  flex: 1;
  overflow: auto;
  padding: 8px 12px 16px;
}
.group__title {
  margin: 10px 0 6px;
  font-size: 12px;
  color: #8c959f;
}
.group__items {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}
.item {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 8px;
  border: 1px solid #e4e8ee;
  border-radius: 6px;
  background: #fff;
  cursor: grab;
  transition: border-color 0.15s ease;
}
.item:hover {
  border-color: #1677ff;
}
.item__name {
  font-size: 13px;
  color: #1f2328;
}
.item__type {
  font-size: 10px;
  color: #a3acb6;
  font-family: ui-monospace, monospace;
}
.palette__empty {
  padding: 24px 0;
  text-align: center;
  font-size: 12px;
  color: #8c959f;
}
</style>
