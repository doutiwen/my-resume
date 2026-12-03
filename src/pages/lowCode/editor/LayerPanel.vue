<template>
  <div class="layer-panel">
    <LayerNode
      :node="rootNode"
      :depth="0"
      :selected-id="selection.state.selectedId"
      :registry="registry"
      @select="onSelect"
      @hover="onHover"
      @move="onMove"
      @remove="onRemove"
      @toggle="onToggle"
    />
  </div>
</template>

<script setup>
import { computed } from 'vue';
import LayerNode from './LayerNode.vue';

const props = defineProps({
  store: { type: Object, required: true },
  selection: { type: Object, required: true },
  commands: { type: Object, required: true },
  registry: { type: Object, required: true },
});

// 依赖文档版本号，保证增删改后图层树刷新
const rootNode = computed(() => {
  void props.store.meta.version;
  return props.store.root;
});

function onSelect(id) {
  props.selection.select(id);
}

function onHover(id) {
  props.selection.hover(id);
}

// 在同一个插槽内上移/下移
function onMove(id, direction) {
  const target = props.store.find(id);
  if (!target || !target.parentId) return;
  const parent = props.store.getNode(target.parentId);
  const list = parent.slots[target.slotName] || [];
  const nextIndex = target.index + direction;
  if (nextIndex < 0 || nextIndex >= list.length) return;
  props.commands.moveNode(id, target.parentId, target.slotName, nextIndex);
}

function onRemove(id) {
  props.commands.removeNode(id);
  if (props.selection.state.selectedId === id) props.selection.clear();
}

// 切换隐藏/锁定
function onToggle(id, key) {
  const node = props.store.getNode(id);
  if (!node) return;
  props.commands.updateMeta(id, { [key]: !node.meta?.[key] });
}
</script>

<style scoped>
.layer-panel {
  height: 100%;
  overflow: auto;
  padding: 8px 6px 16px;
}
</style>
