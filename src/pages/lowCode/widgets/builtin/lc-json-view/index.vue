<template>
  <div class="lc-json-view" :class="`is-${theme}`" :style="css">
    <div class="lc-json-view__head">
      <span>JSON</span>
      <button
        v-if="showCopy && hasData"
        type="button"
        class="lc-json-view__copy"
        @click="copy"
      >
        {{ copied ? '已复制' : '复制' }}
      </button>
    </div>

    <div v-if="!hasData" class="lc-json-view__empty">暂无数据</div>

    <div v-else class="lc-json-view__body">
      <div
        v-for="row in rows"
        :key="row.path"
        class="lc-json-view__row"
        :style="{ paddingLeft: `${row.depth * 14}px` }"
      >
        <button
          v-if="row.expandable"
          type="button"
          class="lc-json-view__toggle"
          @click="toggle(row)"
        >
          {{ row.expanded ? '▾' : '▸' }}
        </button>
        <span v-else class="lc-json-view__toggle is-placeholder" />
        <span class="lc-json-view__key">{{ row.key }}</span>
        <span class="lc-json-view__colon">:</span>
        <span class="lc-json-view__value" :class="`is-${row.type}`">{{ row.preview }}</span>
      </div>
    </div>
  </div>
</template>

<script setup>
// 只读 JSON 树：按默认层数展开，支持逐级折叠与复制全文
import { computed, onBeforeUnmount, ref } from 'vue';
import { styleToCss } from '../../../core/style';

const props = defineProps({
  node: { type: Object, required: true },
  data: { type: null, default: null },
});

const css = computed(() => styleToCss(props.node.style));

const hasData = computed(() => props.data != null);
const showCopy = computed(() => props.node.props?.showCopy !== false);
const theme = computed(() => (props.node.props?.theme === 'dark' ? 'dark' : 'light'));
const maxDepth = computed(() => {
  const depth = Number(props.node.props?.defaultDepth);
  return Number.isFinite(depth) && depth >= 0 ? Math.floor(depth) : 2;
});

// 用户手动展开 / 收起的覆盖值：path -> boolean
const overrides = ref(new Map());

function typeOf(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

function primitiveText(value, type) {
  if (type === 'string') {
    const text = value.length > 120 ? `${value.slice(0, 120)}…` : value;
    return `"${text}"`;
  }
  if (type === 'undefined') return 'undefined';
  if (type === 'function') return '[Function]';
  if (type === 'bigint') return `${value}n`;
  return String(value);
}

function previewOf(value, type) {
  if (type === 'array') return `[ ${value.length} 项 ]`;
  if (type === 'object') return `{ ${Object.keys(value).length} 项 }`;
  return primitiveText(value, type);
}

const rows = computed(() => {
  const root = props.data;
  if (root == null) return [];

  const output = [];
  const walk = (value, key, depth, path) => {
    const type = typeOf(value);
    const expandable = type === 'object' || type === 'array';
    // 默认按层数展开，用户的显式操作优先
    const expanded = expandable
      ? (overrides.value.has(path) ? overrides.value.get(path) : depth < maxDepth.value)
      : false;
    output.push({
      path,
      key,
      depth,
      type,
      expandable,
      expanded,
      preview: previewOf(value, type),
    });
    if (!expandable || !expanded) return;
    for (const [childKey, childValue] of Object.entries(value)) {
      walk(childValue, childKey, depth + 1, `${path}/${childKey}`);
    }
  };

  const rootType = typeOf(root);
  if (rootType === 'object' || rootType === 'array') {
    for (const [key, value] of Object.entries(root)) walk(value, key, 0, key);
  } else {
    walk(root, '(root)', 0, '(root)');
  }
  return output;
});

function toggle(row) {
  if (!row.expandable) return;
  const next = new Map(overrides.value);
  next.set(row.path, !row.expanded);
  overrides.value = next;
}

const copied = ref(false);
let copyTimer = null;

async function copy() {
  try {
    if (typeof navigator === 'undefined' || !navigator.clipboard?.writeText) return;
    const text = JSON.stringify(props.data, null, 2);
    if (text == null) return;
    await navigator.clipboard.writeText(text);
    copied.value = true;
    if (copyTimer) clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      copied.value = false;
    }, 1200);
  } catch {
    // 剪贴板不可用时静默处理
  }
}

onBeforeUnmount(() => {
  if (copyTimer) clearTimeout(copyTimer);
});
</script>

<style scoped>
.lc-json-view {
  --json-key: #0550ae;
  --json-string: #1a7f37;
  --json-number: #b35900;
  --json-boolean: #8250df;
  --json-muted: #6e7781;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 6px;
  overflow: auto;
  font-family: ui-monospace, 'SFMono-Regular', Consolas, monospace;
}
.lc-json-view.is-light {
  background: #f6f8fa;
  color: #24292f;
}
.lc-json-view.is-dark {
  --json-key: #7dd3fc;
  --json-string: #86efac;
  --json-number: #fbbf24;
  --json-boolean: #c4b5fd;
  --json-muted: #94a3b8;
  background: #0f172a;
  color: #e2e8f0;
}
.lc-json-view__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11px;
  opacity: 0.75;
}
.lc-json-view__copy {
  padding: 1px 8px;
  border: 1px solid currentColor;
  border-radius: 999px;
  background: transparent;
  color: inherit;
  font-size: 11px;
  cursor: pointer;
  opacity: 0.7;
}
.lc-json-view__copy:hover {
  opacity: 1;
}
.lc-json-view__empty {
  padding: 8px 0;
  font-size: 12px;
  opacity: 0.55;
}
.lc-json-view__body {
  display: flex;
  flex-direction: column;
}
.lc-json-view__row {
  display: flex;
  align-items: baseline;
  gap: 2px;
  line-height: 1.7;
  white-space: pre-wrap;
  word-break: break-all;
}
.lc-json-view__toggle {
  width: 13px;
  flex: none;
  padding: 0;
  border: none;
  background: transparent;
  color: inherit;
  font-size: 10px;
  line-height: 1;
  cursor: pointer;
  opacity: 0.7;
}
.lc-json-view__toggle.is-placeholder {
  cursor: default;
}
.lc-json-view__key {
  color: var(--json-key);
}
.lc-json-view__colon {
  margin-right: 4px;
  opacity: 0.5;
}
.lc-json-view__value.is-string {
  color: var(--json-string);
}
.lc-json-view__value.is-number {
  color: var(--json-number);
}
.lc-json-view__value.is-boolean {
  color: var(--json-boolean);
}
.lc-json-view__value.is-null,
.lc-json-view__value.is-undefined {
  color: var(--json-muted);
}
</style>
