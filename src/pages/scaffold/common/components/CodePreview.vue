<template>
  <div class="code-preview">
    <div class="code-preview__head">
      <span class="code-preview__lang">{{ lang || 'text' }}</span>
      <span class="code-preview__count">{{ lines.length }} 行</span>
    </div>
    <div class="code-preview__body" :style="{ maxHeight: expanded ? 'none' : maxHeight }">
      <div v-for="(line, index) in visibleLines" :key="index" class="code-line">
        <span class="code-line__no">{{ index + 1 }}</span>
        <!-- eslint-disable-next-line vue/no-v-html -- 文本先经过 HTML 转义，v-html 只用于着色 -->
        <code class="code-line__text" v-html="line.html"></code>
      </div>
    </div>
    <button v-if="lines.length > collapseAt" class="code-preview__more" @click="expanded = !expanded">
      {{ expanded ? '收起代码' : `展开全部 ${lines.length} 行` }}
    </button>
  </div>
</template>

<script setup>
  import { computed, ref } from 'vue';

  const props = defineProps({
    code: { type: String, default: '' },
    lang: { type: String, default: 'text' },
    maxHeight: { type: String, default: '320px' },
    collapseAt: { type: Number, default: 60 },
  });

  const expanded = ref(false);

  // 关键字集合：只做轻量着色，不引入第三方高亮库
  const KEYWORDS = [
    'import', 'from', 'export', 'default', 'const', 'let', 'var', 'function', 'return',
    'if', 'else', 'for', 'while', 'class', 'extends', 'new', 'await', 'async', 'try',
    'catch', 'finally', 'throw', 'typeof', 'interface', 'type', 'enum', 'as', 'of',
    'in', 'true', 'false', 'null', 'undefined', 'void', 'this', 'super', 'yield',
    'switch', 'case', 'break', 'continue',
  ];

  const TOKEN_RE = new RegExp(
    `("(?:[^"\\\\]|\\\\.)*"|'(?:[^'\\\\]|\\\\.)*'|\`(?:[^\`\\\\]|\\\\.)*\`)|(\\/\\/[^\\n]*)|(\\b\\d+(?:\\.\\d+)?\\b)|(\\b(?:${KEYWORDS.join('|')})\\b)`,
    'g',
  );

  const HASH_COMMENT_LANGS = ['yaml', 'text', 'dockerfile', 'nginx', 'md', 'sh'];

  function escapeHtml(text) {
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  // 单行着色：注释整行优先，其余按字符串、数字、关键字依次标记
  function highlightLine(raw) {
    const escaped = escapeHtml(raw);
    const trimmed = raw.trim();
    const isComment =
      trimmed.startsWith('//') ||
      trimmed.startsWith('/*') ||
      trimmed.startsWith('*') ||
      trimmed.startsWith('<!--') ||
      (HASH_COMMENT_LANGS.includes(props.lang) && trimmed.startsWith('#'));

    if (isComment) return `<span class="tk-comment">${escaped}</span>`;

    let result = '';
    let lastIndex = 0;
    let match = TOKEN_RE.exec(escaped);
    while (match) {
      result += escaped.slice(lastIndex, match.index);
      if (match[1]) result += `<span class="tk-string">${match[1]}</span>`;
      else if (match[2]) result += `<span class="tk-comment">${match[2]}</span>`;
      else if (match[3]) result += `<span class="tk-number">${match[3]}</span>`;
      else if (match[4]) result += `<span class="tk-keyword">${match[4]}</span>`;
      lastIndex = match.index + match[0].length;
      match = TOKEN_RE.exec(escaped);
    }
    result += escaped.slice(lastIndex);
    return result;
  }

  const lines = computed(() => {
    const source = String(props.code || '').replace(/\n$/, '');
    if (!source) return [];
    return source.split('\n').map((raw) => ({ raw, html: highlightLine(raw) }));
  });

  const visibleLines = computed(() =>
    expanded.value || lines.value.length <= props.collapseAt
      ? lines.value
      : lines.value.slice(0, props.collapseAt),
  );
</script>

<style scoped>
  .code-preview {
    border: 1px solid var(--sc-line);
    border-radius: 8px;
    background: rgba(4, 9, 16, 0.72);
    overflow: hidden;
  }

  .code-preview__head {
    display: flex;
    justify-content: space-between;
    padding: 6px 10px;
    border-bottom: 1px solid var(--sc-line);
    color: var(--sc-faint);
    font-size: 11px;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .code-preview__body {
    overflow: auto;
  }

  .code-line {
    display: flex;
    gap: 12px;
    padding: 1px 10px;
    font-family: var(--sc-mono);
    font-size: 12px;
    line-height: 20px;
    white-space: pre;
  }

  .code-line:hover {
    background: rgba(110, 168, 254, 0.06);
  }

  .code-line__no {
    flex: 0 0 30px;
    color: var(--sc-faint);
    text-align: right;
    user-select: none;
  }

  .code-line__text {
    color: #c7d6e8;
  }

  .code-preview__more {
    width: 100%;
    padding: 7px;
    border: none;
    border-top: 1px solid var(--sc-line);
    background: rgba(110, 168, 254, 0.06);
    color: var(--sc-accent-2);
    font-size: 12px;
    cursor: pointer;
  }

  .code-preview__more:hover {
    background: rgba(110, 168, 254, 0.12);
  }

  /* 着色 token：作用域内通过 :deep 穿透 v-html */
  .code-line__text :deep(.tk-comment) {
    color: #5c7089;
    font-style: italic;
  }

  .code-line__text :deep(.tk-string) {
    color: #9ad6a6;
  }

  .code-line__text :deep(.tk-keyword) {
    color: #7fb2ff;
  }

  .code-line__text :deep(.tk-number) {
    color: #f0b45a;
  }
</style>
