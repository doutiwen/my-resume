<template>
  <div class="layer">
    <div
      class="layer__row"
      :class="{ 'layer__row--active': selectedId === node.id }"
      :style="{ paddingLeft: `${depth * 12 + 8}px` }"
      @click.stop="emit('select', node.id)"
      @mouseenter="emit('hover', node.id)"
    >
      <span class="layer__title">{{ title }}</span>
      <span class="layer__ops">
        <button
          type="button"
          title="隐藏/显示"
          :class="{ on: node.meta?.hidden }"
          @click.stop="emit('toggle', node.id, 'hidden')"
        >
          隐
        </button>
        <button
          type="button"
          title="锁定/解锁"
          :class="{ on: node.meta?.locked }"
          @click.stop="emit('toggle', node.id, 'locked')"
        >
          锁
        </button>
        <button type="button" title="上移" @click.stop="emit('move', node.id, -1)">↑</button>
        <button type="button" title="下移" @click.stop="emit('move', node.id, 1)">↓</button>
        <button
          type="button"
          title="删除"
          class="danger"
          :disabled="node.meta?.locked"
          @click.stop="emit('remove', node.id)"
        >
          ×
        </button>
      </span>
    </div>

    <LayerNode
      v-for="child in children"
      :key="child.id"
      :node="child"
      :depth="depth + 1"
      :selected-id="selectedId"
      :registry="registry"
      @select="emit('select', $event)"
      @hover="emit('hover', $event)"
      @move="(id, dir) => emit('move', id, dir)"
      @remove="emit('remove', $event)"
      @toggle="(id, key) => emit('toggle', id, key)"
    />
  </div>
</template>

<script setup>
import { computed } from 'vue';

defineOptions({ name: 'LayerNode' });

const props = defineProps({
  node: { type: Object, required: true },
  depth: { type: Number, default: 0 },
  selectedId: { type: String, default: '' },
  registry: { type: Object, required: true },
});
const emit = defineEmits(['select', 'hover', 'move', 'remove', 'toggle']);

const title = computed(() => props.registry.get(props.node.type)?.title || props.node.type);

// 按插槽顺序展开子节点
const children = computed(() => {
  const slots = props.node.slots || {};
  return Object.keys(slots).flatMap((name) => slots[name] || []);
});
</script>

<style scoped>
.layer__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  height: 28px;
  padding-right: 6px;
  border-radius: 4px;
  cursor: pointer;
  font-size: 12px;
  color: #3d444d;
}
.layer__row:hover {
  background: #f2f5f9;
}
.layer__row--active {
  background: #e8f1ff;
  color: #1677ff;
}
.layer__title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.layer__ops {
  display: flex;
  gap: 2px;
  opacity: 0;
}
.layer__row:hover .layer__ops {
  opacity: 1;
}
.layer__ops button {
  width: 18px;
  height: 18px;
  border: none;
  border-radius: 3px;
  background: transparent;
  color: #57606a;
  cursor: pointer;
  font-size: 12px;
  line-height: 1;
}
.layer__ops button:hover {
  background: #dfe6ee;
}
.layer__ops button:disabled {
  opacity: 0.3;
  cursor: not-allowed;
  background: transparent;
}
.layer__ops button.on {
  color: #1677ff;
  background: #e8f1ff;
}
.layer__ops .danger:hover {
  background: #ffe3e0;
  color: #cf1322;
}
</style>
