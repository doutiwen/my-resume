<template>
  <div class="file-tree">
    <div class="file-tree__head">
      <div class="file-tree__search">
        <span class="file-tree__icon">⌕</span>
        <input v-model="keyword" type="text" placeholder="搜索文件或目录" />
        <button v-if="keyword" class="file-tree__clear" @click="keyword = ''">×</button>
      </div>
      <div class="file-tree__meta">
        <span>{{ fileCount }} 个文件</span>
        <span v-if="diffSummary">变更 +{{ diffSummary.added }} ~{{ diffSummary.modified }} -{{ diffSummary.removed }}</span>
      </div>
    </div>

    <div class="file-tree__body">
      <TreeNode
        v-for="child in filteredTree.children"
        :key="child.path"
        :node="child"
        :depth="0"
        :status-map="statusMap"
        :selected-path="selectedPath"
        :force-open="Boolean(keyword.trim())"
        @select="$emit('select', $event)"
      />
      <div v-if="!filteredTree.children.length" class="file-tree__empty">
        没有匹配的文件
      </div>
    </div>
  </div>
</template>

<script setup>
  import { computed, ref } from 'vue';
  import TreeNode from './TreeNode.vue';

  const props = defineProps({
    tree: { type: Object, required: true },
    statusMap: { type: Object, default: () => ({}) },
    selectedPath: { type: String, default: '' },
    diffSummary: { type: Object, default: null },
  });

  defineEmits(['select']);

  const keyword = ref('');

  const fileCount = computed(() => {
    let count = 0;
    const walk = (node) => {
      node.children.forEach((child) => {
        if (child.type === 'file') count += 1;
        else walk(child);
      });
    };
    walk(props.tree);
    return count;
  });

  // 搜索时保留命中节点及其祖先；命中目录则保留整个子树
  function filterNode(node) {
    const query = keyword.value.trim().toLowerCase();
    if (!query) return node;
    if (node.name.toLowerCase().includes(query)) return node;
    const children = node.children.map(filterNode).filter(Boolean);
    if (children.length) return { ...node, children };
    return null;
  }

  const filteredTree = computed(() => filterNode(props.tree) || { ...props.tree, children: [] });
</script>

<style scoped>
  .file-tree {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
  }

  .file-tree__head {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 12px;
    border-bottom: 1px solid var(--sc-line);
  }

  .file-tree__search {
    display: flex;
    align-items: center;
    gap: 6px;
    flex: 1;
    max-width: 320px;
    padding: 5px 9px;
    border: 1px solid var(--sc-line);
    border-radius: 6px;
    background: rgba(4, 9, 16, 0.5);
  }

  .file-tree__search:focus-within {
    border-color: var(--sc-line-strong);
  }

  .file-tree__icon {
    color: var(--sc-faint);
    font-size: 14px;
  }

  .file-tree__search input {
    flex: 1;
    border: none;
    outline: none;
    background: transparent;
    color: var(--sc-text);
    font-size: 12px;
  }

  .file-tree__search input::placeholder {
    color: var(--sc-faint);
  }

  .file-tree__clear {
    border: none;
    background: transparent;
    color: var(--sc-faint);
    cursor: pointer;
  }

  .file-tree__meta {
    display: flex;
    gap: 12px;
    color: var(--sc-faint);
    font-size: 11px;
  }

  .file-tree__body {
    flex: 1;
    overflow: auto;
    padding: 6px 0;
  }

  .file-tree__empty {
    padding: 40px 0;
    color: var(--sc-faint);
    font-size: 12px;
    text-align: center;
  }
</style>
