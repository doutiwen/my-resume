<template>
  <div class="tree-node">
    <div
      class="tree-row"
      :class="{ 'is-dir': isDir, 'is-active': selectedPath === node.path, 'is-removed': status === 'D' }"
      :style="{ paddingLeft: `${depth * 14 + 10}px` }"
      @click="onClick"
    >
      <span v-if="isDir" class="tree-caret">{{ open ? '▾' : '▸' }}</span>
      <span v-else class="tree-dot" :class="`lang-${node.lang || 'text'}`"></span>
      <span class="tree-name">{{ node.name }}</span>
      <span v-if="isDir" class="tree-count">{{ fileCount }}</span>
      <span v-if="status" class="tree-status" :class="`status-${status}`">{{ status }}</span>
    </div>

    <div v-if="isDir && open" class="tree-children">
      <TreeNode
        v-for="child in node.children"
        :key="child.path"
        :node="child"
        :depth="depth + 1"
        :status-map="statusMap"
        :selected-path="selectedPath"
        :force-open="forceOpen"
        @select="$emit('select', $event)"
      />
    </div>
  </div>
</template>

<script setup>
  import { computed, ref, watch } from 'vue';

  defineOptions({ name: 'TreeNode' });

  const props = defineProps({
    node: { type: Object, required: true },
    depth: { type: Number, default: 0 },
    statusMap: { type: Object, default: () => ({}) },
    selectedPath: { type: String, default: '' },
    forceOpen: { type: Boolean, default: false },
  });

  const emit = defineEmits(['select']);

  const isDir = computed(() => props.node.type === 'dir');
  const status = computed(() => props.statusMap[props.node.path] || '');

  // 目录默认展开前两层，搜索时强制展开
  const open = ref(props.depth < 2 || props.forceOpen);

  watch(
    () => props.forceOpen,
    (value) => {
      if (value) open.value = true;
    },
  );

  // 目录下累计文件数，让空目录一眼可见
  const fileCount = computed(() => {
    let count = 0;
    const walk = (node) => {
      node.children.forEach((child) => {
        if (child.type === 'file') count += 1;
        else walk(child);
      });
    };
    if (isDir.value) walk(props.node);
    return count;
  });

  function onClick() {
    if (isDir.value) {
      open.value = !open.value;
      return;
    }
    emit('select', props.node.path);
  }
</script>

<style scoped>
  .tree-row {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 26px;
    padding-right: 10px;
    border-left: 2px solid transparent;
    color: var(--sc-muted);
    font-size: 12.5px;
    cursor: pointer;
    transition: background 0.15s ease, color 0.15s ease;
  }

  .tree-row:hover {
    background: rgba(110, 168, 254, 0.07);
    color: var(--sc-text);
  }

  .tree-row.is-active {
    border-left-color: var(--sc-accent);
    background: rgba(62, 224, 197, 0.08);
    color: var(--sc-accent);
  }

  .tree-row.is-removed {
    opacity: 0.55;
  }

  .tree-caret {
    width: 12px;
    color: var(--sc-faint);
    font-size: 10px;
  }

  .tree-dot {
    width: 6px;
    height: 6px;
    border-radius: 2px;
    background: var(--sc-faint);
  }

  .tree-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .tree-count {
    margin-left: auto;
    color: var(--sc-faint);
    font-family: var(--sc-mono);
    font-size: 10px;
  }

  .tree-status {
    padding: 0 4px;
    border-radius: 3px;
    font-family: var(--sc-mono);
    font-size: 10px;
    line-height: 15px;
  }

  .status-A {
    background: rgba(69, 214, 127, 0.16);
    color: var(--sc-add);
  }

  .status-M {
    background: rgba(240, 180, 90, 0.16);
    color: var(--sc-mod);
  }

  .status-D {
    background: rgba(255, 107, 129, 0.16);
    color: var(--sc-del);
  }

  /* 文件类型色点 */
  .lang-ts,
  .lang-tsx {
    background: #6ea8fe;
  }

  .lang-js,
  .lang-jsx {
    background: #f0cd5a;
  }

  .lang-vue {
    background: #3ee0c5;
  }

  .lang-json {
    background: #f0b45a;
  }

  .lang-css,
  .lang-scss {
    background: #d98adf;
  }

  .lang-md {
    background: #9aa9bb;
  }

  .lang-yaml {
    background: #c084fc;
  }

  .lang-svg {
    background: #5ad4d4;
  }
</style>
