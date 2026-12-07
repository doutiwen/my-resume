<template>
  <div class="doc-view">
    <div class="doc-view__head">
      <div class="doc-view__search">
        <span>⌕</span>
        <input v-model="keyword" type="text" placeholder="搜索目录、文件或说明" />
      </div>
      <span class="doc-view__count">{{ statements.length }} 个目录条目</span>
    </div>

    <div class="doc-view__body">
      <section v-if="rootFiles.length" class="doc-card doc-card--root">
        <header>
          <div class="doc-card__title">
            <span class="doc-card__name">根目录文件</span>
            <span class="doc-card__path">/</span>
          </div>
          <p class="doc-card__purpose">直接放在项目根目录的清单、配置与说明文件</p>
        </header>
        <ul class="doc-files">
          <li v-for="file in rootFiles" :key="file.path" @click="$emit('select', file.path)">
            <span class="doc-file__dot" :class="`lang-${file.lang || 'text'}`"></span>
            <span class="doc-file__name">{{ file.name }}</span>
            <span class="doc-file__purpose">{{ file.purpose }}</span>
          </li>
        </ul>
      </section>

      <section v-for="dir in filteredDirs" :key="dir.path" class="doc-card">
        <header>
          <div class="doc-card__title">
            <span class="doc-card__name">{{ dir.name }}/</span>
            <span class="doc-card__path">{{ dir.path }}</span>
          </div>
          <p class="doc-card__purpose">{{ dir.purpose }}</p>
        </header>
        <ul class="doc-files">
          <li v-for="file in dir.files" :key="file.path" @click="$emit('select', file.path)">
            <span class="doc-file__dot" :class="`lang-${file.lang || 'text'}`"></span>
            <span class="doc-file__name">{{ file.name }}</span>
            <span class="doc-file__purpose">{{ file.purpose }}</span>
          </li>
        </ul>
      </section>

      <div v-if="!rootFiles.length && !filteredDirs.length" class="doc-view__empty">
        没有匹配的目录或文件
      </div>
    </div>
  </div>
</template>

<script setup>
  import { computed, ref } from 'vue';

  const props = defineProps({
    tree: { type: Object, required: true },
    dirs: { type: Array, required: true },
  });

  defineEmits(['select']);

  const keyword = ref('');

  const rootFiles = computed(() => {
    const query = keyword.value.trim().toLowerCase();
    return props.tree.children.filter((child) => {
      if (child.type !== 'file') return false;
      if (!query) return true;
      return `${child.name} ${child.purpose}`.toLowerCase().includes(query);
    });
  });

  const filteredDirs = computed(() => {
    const query = keyword.value.trim().toLowerCase();
    const list = props.dirs
      .map((dir) => {
        if (!query) return dir;
        const dirMatch = `${dir.path} ${dir.purpose}`.toLowerCase().includes(query);
        if (dirMatch) return dir;
        const files = dir.files.filter((file) =>
          `${file.name} ${file.purpose}`.toLowerCase().includes(query),
        );
        return files.length ? { ...dir, files } : null;
      })
      .filter(Boolean);
    return list;
  });

  // 搜索时用于显示命中数量的简单统计
  const statements = computed(() => props.dirs.length);
</script>

<style scoped>
  .doc-view {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
  }

  .doc-view__head {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 10px 12px;
    border-bottom: 1px solid var(--sc-line);
  }

  .doc-view__search {
    display: flex;
    align-items: center;
    gap: 6px;
    flex: 1;
    max-width: 320px;
    padding: 5px 9px;
    border: 1px solid var(--sc-line);
    border-radius: 6px;
    background: rgba(4, 9, 16, 0.5);
    color: var(--sc-faint);
  }

  .doc-view__search input {
    flex: 1;
    border: none;
    outline: none;
    background: transparent;
    color: var(--sc-text);
    font-size: 12px;
  }

  .doc-view__search input::placeholder {
    color: var(--sc-faint);
  }

  .doc-view__count {
    color: var(--sc-faint);
    font-size: 11px;
  }

  .doc-view__body {
    flex: 1;
    overflow: auto;
    padding: 12px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .doc-card {
    padding: 12px 14px;
    border: 1px solid var(--sc-line);
    border-radius: 8px;
    background: rgba(9, 17, 30, 0.55);
  }

  .doc-card--root {
    border-color: rgba(110, 168, 254, 0.22);
  }

  .doc-card__title {
    display: flex;
    align-items: baseline;
    gap: 8px;
  }

  .doc-card__name {
    color: var(--sc-text);
    font-size: 13px;
    font-weight: 600;
  }

  .doc-card__path {
    color: var(--sc-faint);
    font-family: var(--sc-mono);
    font-size: 10px;
  }

  .doc-card__purpose {
    margin: 4px 0 10px;
    color: var(--sc-muted);
    font-size: 11.5px;
    line-height: 1.6;
  }

  .doc-files {
    display: flex;
    flex-direction: column;
    gap: 1px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .doc-files li {
    display: flex;
    align-items: baseline;
    gap: 8px;
    padding: 4px 6px;
    border-radius: 4px;
    cursor: pointer;
  }

  .doc-files li:hover {
    background: rgba(110, 168, 254, 0.08);
  }

  .doc-file__dot {
    flex-shrink: 0;
    width: 5px;
    height: 5px;
    border-radius: 1px;
    background: var(--sc-faint);
  }

  .doc-file__name {
    flex-shrink: 0;
    color: var(--sc-accent-2);
    font-family: var(--sc-mono);
    font-size: 11px;
  }

  .doc-file__purpose {
    overflow: hidden;
    color: var(--sc-faint);
    font-size: 11px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .doc-view__empty {
    padding: 50px 0;
    color: var(--sc-faint);
    font-size: 12px;
    text-align: center;
  }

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

  .lang-yaml {
    background: #c084fc;
  }

  .lang-svg {
    background: #5ad4d4;
  }

  .lang-md {
    background: #9aa9bb;
  }
</style>
