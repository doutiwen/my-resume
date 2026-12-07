<template>
  <div class="diff-view">
    <div class="diff-view__summary">
      <span class="diff-pill diff-pill--add">新增 {{ summary.added }}</span>
      <span class="diff-pill diff-pill--mod">修改 {{ summary.modified }}</span>
      <span class="diff-pill diff-pill--del">删除 {{ summary.removed }}</span>
      <span class="diff-pill">行变更 +{{ summary.addedLines }} / -{{ summary.removedLines }}</span>
    </div>

    <div class="diff-view__body">
      <div v-if="isEmpty" class="diff-view__empty">
        <p>当前配置还没有产生变更</p>
        <span>切换左侧任意选项，这里会列出受影响的文件与逐行差异</span>
      </div>

      <section v-for="section in sections" :key="section.key" class="diff-section">
        <h4>
          {{ section.title }}
          <span>{{ section.items.length }}</span>
        </h4>

        <article v-for="item in section.items" :key="item.path" class="diff-item">
          <header @click="toggle(item.path)">
            <span class="diff-badge" :class="`status-${item.status}`">{{ item.status }}</span>
            <span class="diff-path">{{ item.path }}</span>
            <span class="diff-stat">
              <em v-if="item.addedLines">+{{ item.addedLines }}</em>
              <i v-if="item.removedLines">-{{ item.removedLines }}</i>
            </span>
            <span class="diff-caret">{{ isOpen(item.path) ? '▾' : '▸' }}</span>
          </header>

          <div v-if="isOpen(item.path)" class="diff-content">
            <!-- 修改：展示 hunk -->
            <template v-if="item.status === 'M'">
              <div v-for="(hunk, index) in item.hunks" :key="index" class="diff-hunk">
                <div class="diff-hunk__head">
                  @@ -{{ hunk.oldStart }} +{{ hunk.newStart }} @@
                </div>
                <div
                  v-for="(line, lineIndex) in annotateHunk(hunk)"
                  :key="lineIndex"
                  class="diff-line"
                  :class="`is-${line.type}`"
                >
                  <span class="diff-ln">{{ line.oldNo }}</span>
                  <span class="diff-ln">{{ line.newNo }}</span>
                  <span class="diff-sign">{{ line.sign }}</span>
                  <code>{{ line.text || ' ' }}</code>
                </div>
              </div>
            </template>

            <!-- 新增 / 删除：展示完整内容 -->
            <template v-else>
              <div
                v-for="(line, index) in contentLines(item.content)"
                :key="index"
                class="diff-line"
                :class="item.status === 'A' ? 'is-add' : 'is-del'"
              >
                <span class="diff-ln">{{ index + 1 }}</span>
                <span class="diff-sign">{{ item.status === 'A' ? '+' : '-' }}</span>
                <code>{{ line || ' ' }}</code>
              </div>
              <p v-if="item.content.split('\n').length > 80" class="diff-truncated">
                仅展示前 80 行，完整内容请在目录树中查看
              </p>
            </template>
          </div>
        </article>
      </section>
    </div>
  </div>
</template>

<script setup>
  import { computed, reactive } from 'vue';

  const props = defineProps({
    diff: { type: Object, default: null },
  });

  defineEmits(['select']);

  const openPaths = reactive(new Set());

  const summary = computed(
    () => props.diff?.summary || { added: 0, removed: 0, modified: 0, addedLines: 0, removedLines: 0 },
  );

  const isEmpty = computed(
    () => summary.value.added + summary.value.removed + summary.value.modified === 0,
  );

  const sections = computed(() => {
    if (!props.diff) return [];
    const { modified = [], added = [], removed = [] } = props.diff;
    return [
      {
        key: 'modified',
        title: '修改的文件',
        items: modified.map((item) => ({
          status: 'M',
          path: item.path,
          hunks: item.hunks,
          addedLines: item.addedLines,
          removedLines: item.removedLines,
        })),
      },
      {
        key: 'added',
        title: '新增的文件',
        items: added.map((item) => ({
          status: 'A',
          path: item.path,
          content: item.content || '',
          addedLines: String(item.content || '').split('\n').length,
          removedLines: 0,
        })),
      },
      {
        key: 'removed',
        title: '删除的文件',
        items: removed.map((item) => ({
          status: 'D',
          path: item.path,
          content: item.content || '',
          addedLines: 0,
          removedLines: String(item.content || '').split('\n').length,
        })),
      },
    ].filter((section) => section.items.length > 0);
  });

  function isOpen(path) {
    return openPaths.has(path);
  }

  function toggle(path) {
    if (openPaths.has(path)) openPaths.delete(path);
    else openPaths.add(path);
  }

  // 给 hunk 里每一行补上行号与符号
  function annotateHunk(hunk) {
    let oldNo = hunk.oldStart;
    let newNo = hunk.newStart;
    return hunk.lines.map((line) => {
      if (line.type === 'same') {
        const item = { ...line, oldNo, newNo, sign: ' ' };
        oldNo += 1;
        newNo += 1;
        return item;
      }
      if (line.type === 'del') {
        const item = { ...line, oldNo, newNo: '', sign: '-' };
        oldNo += 1;
        return item;
      }
      const item = { ...line, oldNo: '', newNo, sign: '+' };
      newNo += 1;
      return item;
    });
  }

  function contentLines(content) {
    return String(content || '').replace(/\n$/, '').split('\n').slice(0, 80);
  }
</script>

<style scoped>
  .diff-view {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
  }

  .diff-view__summary {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding: 10px 12px;
    border-bottom: 1px solid var(--sc-line);
  }

  .diff-pill {
    padding: 2px 8px;
    border: 1px solid var(--sc-line);
    border-radius: 999px;
    color: var(--sc-muted);
    font-family: var(--sc-mono);
    font-size: 10px;
  }

  .diff-pill--add {
    border-color: rgba(69, 214, 127, 0.35);
    color: var(--sc-add);
  }

  .diff-pill--mod {
    border-color: rgba(240, 180, 90, 0.35);
    color: var(--sc-mod);
  }

  .diff-pill--del {
    border-color: rgba(255, 107, 129, 0.35);
    color: var(--sc-del);
  }

  .diff-view__body {
    flex: 1;
    overflow: auto;
    padding: 10px 12px 18px;
  }

  .diff-view__empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    height: 100%;
    color: var(--sc-muted);
    font-size: 13px;
    text-align: center;
  }

  .diff-view__empty span {
    color: var(--sc-faint);
    font-size: 11px;
  }

  .diff-section {
    margin-bottom: 12px;
  }

  .diff-section h4 {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0 0 6px;
    color: var(--sc-muted);
    font-size: 11px;
    font-weight: 500;
    letter-spacing: 0.08em;
  }

  .diff-section h4 span {
    color: var(--sc-faint);
    font-family: var(--sc-mono);
  }

  .diff-item {
    border: 1px solid var(--sc-line);
    border-radius: 6px;
    margin-bottom: 6px;
    overflow: hidden;
    background: rgba(9, 17, 30, 0.5);
  }

  .diff-item > header {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 9px;
    cursor: pointer;
  }

  .diff-item > header:hover {
    background: rgba(110, 168, 254, 0.06);
  }

  .diff-badge {
    flex-shrink: 0;
    width: 16px;
    height: 16px;
    border-radius: 3px;
    font-family: var(--sc-mono);
    font-size: 10px;
    line-height: 16px;
    text-align: center;
  }

  .status-M {
    background: rgba(240, 180, 90, 0.16);
    color: var(--sc-mod);
  }

  .status-A {
    background: rgba(69, 214, 127, 0.16);
    color: var(--sc-add);
  }

  .status-D {
    background: rgba(255, 107, 129, 0.16);
    color: var(--sc-del);
  }

  .diff-path {
    overflow: hidden;
    flex: 1;
    color: var(--sc-text);
    font-family: var(--sc-mono);
    font-size: 11px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .diff-stat {
    flex-shrink: 0;
    font-family: var(--sc-mono);
    font-size: 10px;
  }

  .diff-stat em {
    margin-right: 6px;
    color: var(--sc-add);
    font-style: normal;
  }

  .diff-stat i {
    color: var(--sc-del);
    font-style: normal;
  }

  .diff-caret {
    color: var(--sc-faint);
    font-size: 10px;
  }

  .diff-content {
    border-top: 1px solid var(--sc-line);
    background: rgba(4, 9, 16, 0.56);
    overflow: auto;
    max-height: 420px;
  }

  .diff-hunk + .diff-hunk {
    border-top: 1px dashed var(--sc-line);
  }

  .diff-hunk__head {
    padding: 3px 10px;
    background: rgba(110, 168, 254, 0.06);
    color: var(--sc-faint);
    font-family: var(--sc-mono);
    font-size: 10px;
  }

  .diff-line {
    display: flex;
    gap: 8px;
    padding: 0 10px;
    font-family: var(--sc-mono);
    font-size: 11.5px;
    line-height: 19px;
    white-space: pre;
  }

  .diff-line code {
    color: #c7d6e8;
  }

  .diff-ln {
    flex: 0 0 28px;
    color: var(--sc-faint);
    text-align: right;
    user-select: none;
  }

  .diff-sign {
    flex: 0 0 10px;
    color: var(--sc-faint);
  }

  .diff-line.is-add {
    background: rgba(69, 214, 127, 0.08);
  }

  .diff-line.is-add .diff-sign {
    color: var(--sc-add);
  }

  .diff-line.is-del {
    background: rgba(255, 107, 129, 0.08);
  }

  .diff-line.is-del .diff-sign {
    color: var(--sc-del);
  }

  .diff-truncated {
    margin: 0;
    padding: 6px 10px;
    color: var(--sc-faint);
    font-size: 10px;
  }
</style>
