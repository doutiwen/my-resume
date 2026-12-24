<template>
  <div v-if="pageNode" class="page-bar">
    <div class="page-bar__tabs">
      <button
        v-for="page in pages"
        :key="page.key"
        type="button"
        class="page-bar__tab"
        :class="{ 'is-active': page.key === activeKey }"
        title="单击切换，双击重命名"
        @click="switchPage(page.key)"
        @dblclick="renamePage(page)"
      >
        <span class="page-bar__name">{{ page.title }}</span>
        <span
          v-if="pages.length > 1"
          class="page-bar__remove"
          title="删除页面"
          @click.stop="removePage(page)"
        >
          ×
        </span>
      </button>

      <button
        type="button"
        class="page-bar__add"
        :disabled="pages.length >= MAX_PAGES"
        :title="pages.length >= MAX_PAGES ? '最多 6 个页面' : '新增页面'"
        @click="addPage"
      >
        +
      </button>
    </div>

    <span class="page-bar__tip">
      {{
        activeCount
          ? `${pages.length}/${MAX_PAGES} 个页面 · 双击标签重命名`
          : '当前页面还没有内容，从左侧拖入组件'
      }}
    </span>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { findNode, walk } from '../core/tree';

const props = defineProps({
  store: { type: Object, required: true },
  commands: { type: Object, required: true },
  selection: { type: Object, default: null },
});

const MAX_PAGES = 6;

// 文档里只允许一个多页容器，页面条跟随它工作
const pageNode = computed(() => {
  void props.store.meta.version;
  let found = null;
  walk(props.store.root, (node) => {
    if (!found && node.type === 'LcPages') found = node;
  });
  return found;
});

const pages = computed(() => normalizePages(pageNode.value?.props?.pages));

const activeKey = computed(() => {
  const key = String(pageNode.value?.props?.activeKey || '');
  if (pages.value.some((page) => page.key === key)) return key;
  return pages.value[0]?.key || '';
});

const activeCount = computed(() => {
  const key = activeKey.value;
  if (!key || !pageNode.value?.slots) return 0;
  return (pageNode.value.slots[key] || []).length;
});

function normalizePages(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((page, index) => {
      if (page && typeof page === 'object') {
        return {
          key: String(page.key || `page${index + 1}`),
          title: String(page.title || page.key || `页面 ${index + 1}`),
        };
      }
      return { key: String(page), title: String(page) };
    })
    .filter((page) => /^page[1-6]$/.test(page.key));
}

// 切换页面是视图操作，直接提交文档，不污染撤销历史
function switchPage(key) {
  if (!pageNode.value || key === activeKey.value) return;
  props.store.commit((doc) => {
    const node = findNode(doc, pageNode.value.id)?.node;
    if (!node) return [];
    node.props = { ...node.props, activeKey: key };
    return [node.id];
  });
  props.selection?.clear();
}

// 页面增删改会改变文档结构，统一走整份替换，保证可撤销
function mutatePages(mutator, label) {
  const node = pageNode.value;
  if (!node) return;
  const next = JSON.parse(JSON.stringify(props.store.root));
  const target = findNode(next, node.id)?.node;
  if (!target) return;
  mutator(target);
  props.commands.replaceDocument(next, label);
}

function addPage() {
  const list = pages.value;
  if (list.length >= MAX_PAGES) {
    ElMessage.info('最多支持 6 个页面');
    return;
  }

  const used = new Set(list.map((page) => page.key));
  let index = 1;
  while (index <= MAX_PAGES && used.has(`page${index}`)) index += 1;
  const key = `page${index}`;
  const page = { key, title: `页面 ${index}` };

  mutatePages((node) => {
    node.props = { ...node.props, pages: [...list, page], activeKey: key };
    if (!node.slots) node.slots = {};
    if (!Array.isArray(node.slots[key])) node.slots[key] = [];
  }, `新增页面：${page.title}`);

  ElMessage.success(`已新增「${page.title}」`);
}

async function renamePage(page) {
  let title = '';
  try {
    const result = await ElMessageBox.prompt('页面名称', '重命名页面', {
      inputValue: page.title,
      confirmButtonText: '保存',
      cancelButtonText: '取消',
    });
    title = String(result.value || '').trim();
  } catch {
    return;
  }
  if (!title || title === page.title) return;

  const list = pages.value;
  mutatePages((node) => {
    node.props = {
      ...node.props,
      pages: list.map((item) => (item.key === page.key ? { ...item, title } : item)),
    };
  }, `重命名页面：${title}`);

  ElMessage.success(`已重命名为「${title}」`);
}

async function removePage(page) {
  if (pages.value.length <= 1) {
    ElMessage.info('至少保留一个页面');
    return;
  }

  try {
    await ElMessageBox.confirm(`删除「${page.title}」及其页面内容？`, '删除页面', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消',
    });
  } catch {
    return;
  }

  const remaining = pages.value.filter((item) => item.key !== page.key);
  mutatePages((node) => {
    node.props = {
      ...node.props,
      pages: remaining,
      activeKey:
        node.props?.activeKey === page.key ? remaining[0]?.key || '' : node.props?.activeKey,
    };
    if (node.slots) delete node.slots[page.key];
  }, `删除页面：${page.title}`);

  props.selection?.clear();
  ElMessage.success('页面已删除，可用撤销恢复');
}
</script>

<style scoped>
.page-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 6px 12px;
  background: #fff;
  border-bottom: 1px solid #e4e8ee;
  flex-wrap: wrap;
}
.page-bar__tabs {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-wrap: wrap;
}
.page-bar__tab {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 4px 10px;
  border: 1px solid transparent;
  border-radius: 6px;
  background: transparent;
  color: #57606a;
  font-size: 12px;
  cursor: pointer;
  transition: background 0.15s ease, color 0.15s ease;
}
.page-bar__tab:hover {
  background: #f2f6ff;
  color: #1677ff;
}
.page-bar__tab.is-active {
  border-color: #b6d3ff;
  background: #eef5ff;
  color: #1677ff;
  font-weight: 500;
}
.page-bar__name {
  max-width: 120px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.page-bar__remove {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  color: #8c959f;
  font-size: 12px;
  line-height: 1;
}
.page-bar__remove:hover {
  background: #ffecec;
  color: #cf1322;
}
.page-bar__add {
  width: 24px;
  height: 24px;
  border: 1px dashed #d0d7de;
  border-radius: 6px;
  background: #fff;
  color: #57606a;
  font-size: 14px;
  line-height: 1;
  cursor: pointer;
}
.page-bar__add:hover:not(:disabled) {
  border-color: #1677ff;
  color: #1677ff;
}
.page-bar__add:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.page-bar__tip {
  margin-left: auto;
  font-size: 11px;
  color: #a3acb6;
}
</style>
