<template>
  <div class="editor">
    <Toolbar :history="history" :perf="perf" :mode="mode" @update:mode="mode = $event">
      <el-button size="small" @click="emit('back-home')">首页</el-button>
      <el-button size="small" @click="jsonVisible = true">JSON</el-button>
      <el-dropdown size="small" trigger="click" @command="onExportCommand">
        <el-button size="small" data-tour="export">导出 ▾</el-button>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item command="schema">schema JSON</el-dropdown-item>
            <el-dropdown-item command="html">可运行 HTML</el-dropdown-item>
            <el-dropdown-item command="vue">Vue 组件</el-dropdown-item>
            <el-dropdown-item command="run" divided>在新标签运行</el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
      <el-button size="small" type="primary" plain @click="onDemo">一键演示</el-button>
      <el-button size="small" @click="openPreviewPage">预览页</el-button>
      <el-button size="small" @click="logVisible = true">日志({{ eventLog.items.length }})</el-button>
      <el-button size="small" @click="historyVisible = true">历史({{ history.meta.undoCount }})</el-button>
      <el-button size="small" @click="perfVisible = true">性能</el-button>
      <el-button size="small" @click="lintVisible = true">诊断({{ lintCount }})</el-button>
      <el-button size="small" @click="flowVisible = true">数据流</el-button>
      <el-button size="small" @click="restoreSample">示例</el-button>
      <el-button size="small" @click="clearCanvas">清空</el-button>
      <span class="editor__saved">{{ savedLabel }}</span>
    </Toolbar>

    <div class="editor__body">
      <aside class="editor__left">
        <div class="editor__tabs">
          <button
            type="button"
            :class="{ active: leftTab === 'palette' }"
            @click="leftTab = 'palette'"
          >
            组件
          </button>
          <button
            type="button"
            :class="{ active: leftTab === 'layers' }"
            @click="leftTab = 'layers'"
          >
            图层
          </button>
        </div>
        <div class="editor__panel">
          <Palette v-if="leftTab === 'palette'" :registry="registry" @add="addWidget" />
          <LayerPanel
            v-else
            :store="store"
            :selection="selection"
            :commands="commands"
            :registry="registry"
          />
        </div>
      </aside>

      <Canvas
        :store="store"
        :context="context"
        :selection="selection"
        :commands="commands"
        :registry="registry"
        :clipboard="clipboard"
        :mode="mode"
      />

      <Inspector
        v-if="mode === 'edit'"
        :store="store"
        :commands="commands"
        :selection="selection"
        :registry="registry"
      />
    </div>

    <JsonDrawer
      v-model:visible="jsonVisible"
      :store="store"
      :commands="commands"
      :registry="registry"
    />

    <EventLogPanel v-model:visible="logVisible" />

    <HistoryPanel v-model:visible="historyVisible" :history="history" />

    <PerfPanel v-model:visible="perfVisible" :store="store" />

    <LintPanel
      v-model:visible="lintVisible"
      :store="store"
      :commands="commands"
      :selection="selection"
      :registry="registry"
    />

    <FlowPanel
      v-model:visible="flowVisible"
      :store="store"
      :selection="selection"
      :registry="registry"
    />

    <Tour :visible="tourVisible" @done="finishTour" />
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue';
import { ElMessage } from 'element-plus';
import { DocumentStore } from '../core/document';
import { createContext } from '../core/context';
import { createBus } from '../core/bus';
import { dispatchAction } from '../core/action';
import { perf } from '../core/perf';
import { eventLog } from '../core/event-log';
import { DOC_VERSION, createId, normalizeNode } from '../core/index.js';
import { lint } from '../core/analyzer';
import { cloneWithNewIds, walk } from '../core/tree';
import basicPage from '../demo/basic-page';
import { createEmptyPage } from '../demo/empty-page';
import Canvas from './Canvas.vue';
import EventLogPanel from './EventLogPanel.vue';
import HistoryPanel from './HistoryPanel.vue';
import Inspector from './Inspector.vue';
import JsonDrawer from './JsonDrawer.vue';
import LayerPanel from './LayerPanel.vue';
import LintPanel from './LintPanel.vue';
import FlowPanel from './FlowPanel.vue';
import Palette from './Palette.vue';
import PerfPanel from './PerfPanel.vue';
import Toolbar from './Toolbar.vue';
import Tour from './Tour.vue';
import { createCommands } from './commands';
import { createClipboard } from './clipboard';
import { createRunnableUrl, downloadText, generateRunnableHtml, generateVueSFC } from './codegen';
import { runDemo } from './demo-script';
import { exportSchema } from './export';
import { History } from './history';
import { loadDocument, saveDocument } from './persistence';
import { createRequest } from './request';
import { createSelection } from './selection';

const props = defineProps({
  registry: { type: Object, required: true },
  // 首页带来的意图：single-node / export
  intent: { type: String, default: '' },
});
// 向外通知：返回首页、意图已处理
const emit = defineEmits(['back-home', 'intent-done']);

// 优先恢复上次编辑的内容，非法数据自动回落到示例页
const store = new DocumentStore(loadDocument(props.registry) || basicPage);
const history = new History();
const commands = createCommands(store, history);
const selection = createSelection();
// 剪贴板：与选择集、命令配合完成复制/剪切/粘贴
const clipboard = createClipboard({ store, commands, selection, registry: props.registry });
const mode = ref('edit');
const leftTab = ref('palette');
const jsonVisible = ref(false);
const logVisible = ref(false);
const historyVisible = ref(false);
const perfVisible = ref(false);
const lintVisible = ref(false);
const flowVisible = ref(false);
const tourVisible = ref(false);

// 动作由内核派发，组件不直接改文档
// 页面级共享状态：初始值来自文档根节点，运行时独立维护
const pageState = reactive({ ...(store.root.state || {}) });
const pageSources = reactive({});
const runtime = { context: null };
const bus = createBus({ getStore: () => store, getContext: () => runtime.context });

const context = createContext({
  env: 'edit',
  state: pageState,
  sources: pageSources,
  bus,
  setState: (patch) => Object.assign(pageState, patch),
  action: (op) => dispatchAction(op, null, store, context),
  request: createRequest({ timeout: 8000 }),
});
runtime.context = context;

// 文档里的初始状态变化时同步到运行时（依赖版本号，文档本身不是响应式的）
watch(
  () => {
    void store.meta.version;
    return store.root.state;
  },
  (next) => Object.assign(pageState, next || {}),
  { deep: true },
);

// 整份替换文档后重置状态，避免上一个页面的状态残留
watch(
  () => {
    void store.meta.version;
    return store.root.id;
  },
  () => {
    for (const key of Object.keys(pageState)) delete pageState[key];
    Object.assign(pageState, store.root.state || {});
    for (const key of Object.keys(pageSources)) delete pageSources[key];
  },
);

function clearCanvas() {
  commands.replaceDocument(createEmptyPage(), '清空画布');
  selection.clear();
}

// 恢复示例页，便于清空后一键回到可演示状态
function restoreSample() {
  commands.replaceDocument(basicPage, '恢复示例');
  selection.clear();
}

// 自动保存：文档变更后延迟写入 localStorage
const savedAt = ref(0);
const savedLabel = computed(() =>
  savedAt.value ? `已保存 ${new Date(savedAt.value).toLocaleTimeString()}` : '尚未保存',
);
// 工具栏直接显示诊断条数：改坏引用关系时立刻可见
const lintCount = computed(() => {
  void store.meta.version;
  return lint(store.root, { registry: props.registry }).issues.length;
});
let saveTimer = null;
watch(
  () => store.meta.version,
  () => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveDocument(store.root);
      savedAt.value = Date.now();
    }, 300);
  },
);

// 点击组件卡片：放进最近的容器（选中容器优先，其次祖先，最后页面根）
function addWidget(type) {
  const manifest = props.registry.get(type);
  if (!manifest) return;

  let containerId = store.root.id;
  let cursor = selection.state.selectedId;
  while (cursor) {
    const node = store.getNode(cursor);
    const nodeManifest = node ? props.registry.get(node.type) : null;
    if (nodeManifest?.container) {
      containerId = cursor;
      break;
    }
    cursor = store.find(cursor)?.parentId;
  }

  const container = store.getNode(containerId);
  const containerManifest = props.registry.get(container.type);
  const slotName = containerManifest.container.slots[0]?.name;
  if (!slotName) return;

  const node = normalizeNode(
    { id: createId(), type, version: DOC_VERSION, props: {}, style: {}, events: [] },
    manifest,
  );
  commands.addNode(containerId, slotName, node, -1);
  selection.select(node.id);
}

// 复制选中节点（含子树）
function duplicateSelected() {
  const id = selection.state.selectedId;
  if (!id || id === store.root.id) return;
  const target = store.find(id);
  if (!target) return;
  const copy = cloneWithNewIds(target.node);
  commands.addNode(target.parentId, target.slotName, copy, target.index + 1);
  selection.select(copy.id);
}

function onExportSchema() {
  const errors = exportSchema(store, props.registry);
  if (errors.length) ElMessage.warning(`已导出，但存在 ${errors.length} 个校验问题`);
  else ElMessage.success('schema 已导出');
}

// 导出菜单：schema / 可运行 HTML / Vue 组件 / 直接运行
function onExportCommand(command) {
  const title = store.root.props?.title || '低代码页面';
  if (command === 'schema') {
    onExportSchema();
    return;
  }
  if (command === 'html') {
    downloadText(
      'page.html',
      generateRunnableHtml(store.root, { title, evaluate: context.evaluate }),
      'text/html;charset=utf-8',
    );
    ElMessage.success('可运行 HTML 已导出（含状态、数据源与消息）');
    return;
  }
  if (command === 'vue') {
    downloadText(
      'Page.vue',
      generateVueSFC(store.root, { evaluate: context.evaluate }),
      'text/plain;charset=utf-8',
    );
    ElMessage.success('Vue 组件已导出');
    return;
  }
  if (command === 'run') {
    window.open(createRunnableUrl(store.root, { title, evaluate: context.evaluate }), '_blank');
  }
}

function onDemo() {
  runDemo(
    {
      registry: props.registry,
      commands,
      selection,
      store,
      context,
      setMode: (next) => {
        mode.value = next;
      },
    },
    (step) => ElMessage.info(step),
  );
}

// 打开独立预览页（新标签），数据来自本地已保存的文档
function openPreviewPage() {
  window.open('/lowcodePreview', '_blank');
}

// 首页入口意图：进入后做一次最小演示，避免用户不知道从哪看
function applyIntent(intent) {
  if (intent === 'single-node') {
    const id = findFirstNodeId('LcText');
    if (id) {
      selection.select(id);
      const size = Number(store.getNode(id)?.style?.fontSize) || 14;
      commands.updateStyle(id, { fontSize: size + 2 });
      ElMessage.success('只改了一个节点的字号，可打开「性能」查看更新粒度');
    }
  } else if (intent === 'export') {
    ElMessage.info('点右上角「导出 → 可运行 HTML」，即可下载零依赖页面');
  }
  emit('intent-done');
}

// 找到第一个指定类型的节点，用于意图演示
function findFirstNodeId(type) {
  let found = '';
  walk(store.root, (node) => {
    if (!found && node.type === type) found = node.id;
  });
  return found;
}

// 引导只展示一次
function readTourDone() {
  try {
    return localStorage.getItem('lc-tour-done') === '1';
  } catch {
    return true;
  }
}

function finishTour() {
  tourVisible.value = false;
  try {
    localStorage.setItem('lc-tour-done', '1');
  } catch {
    // 隐私模式下写入失败不影响使用
  }
}

// 快捷键：撤销/重做/删除/复制，输入框内不拦截
function onKeydown(event) {
  const tag = event.target?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || event.target?.isContentEditable) return;

  const meta = event.ctrlKey || event.metaKey;
  const key = event.key.toLowerCase();

  if (meta && key === 'z') {
    event.preventDefault();
    if (event.shiftKey) history.redo();
    else history.undo();
    return;
  }
  if (meta && key === 'y') {
    event.preventDefault();
    history.redo();
    return;
  }
  if (meta && key === 'd') {
    event.preventDefault();
    duplicateSelected();
    return;
  }
  // 复制/剪切/粘贴：走剪贴板，粘贴会自动分配新 id
  if (meta && key === 'c') {
    event.preventDefault();
    clipboard.copy();
    return;
  }
  if (meta && key === 'x') {
    event.preventDefault();
    clipboard.cut();
    return;
  }
  if (meta && key === 'v') {
    event.preventDefault();
    clipboard.paste();
    return;
  }
  if (event.key === 'Delete' || event.key === 'Backspace') {
    const ids = selection.state.selectedIds.filter((id) => id !== store.root.id);
    if (!ids.length) return;
    event.preventDefault();
    if (ids.length > 1) commands.removeNodes(ids);
    else commands.removeNode(ids[0]);
    selection.clear();
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown);
  // 首页入口意图：进入后执行一次最小演示
  if (props.intent) applyIntent(props.intent);
  // 首次进入展示引导；带意图进入时不打扰
  else if (!readTourDone()) tourVisible.value = true;
});
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown);
  if (saveTimer) clearTimeout(saveTimer);
});
</script>

<style scoped>
.editor {
  display: flex;
  flex-direction: column;
  height: 100vh;
  background: #eef1f5;
  color: #1f2328;
  font-family: 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif;
}
.editor__body {
  flex: 1;
  display: flex;
  min-height: 0;
}
.editor__left {
  width: 248px;
  min-width: 248px;
  display: flex;
  flex-direction: column;
  background: #fff;
  border-right: 1px solid #e4e8ee;
  overflow: hidden;
}
.editor__tabs {
  display: flex;
  border-bottom: 1px solid #e4e8ee;
}
.editor__tabs button {
  flex: 1;
  padding: 10px 0;
  border: none;
  background: transparent;
  font-size: 13px;
  color: #57606a;
  cursor: pointer;
}
.editor__tabs button.active {
  color: #1677ff;
  box-shadow: inset 0 -2px 0 #1677ff;
}
.editor__panel {
  flex: 1;
  min-height: 0;
  overflow: hidden;
}
.editor__saved {
  align-self: center;
  margin-left: 4px;
  font-size: 11px;
  color: #8c959f;
}
</style>
