<template>
  <div class="preview">
    <header class="preview__bar">
      <div class="preview__title">
        {{ title }}
        <span v-if="sharedMode" class="preview__badge">分享预览</span>
      </div>

      <el-button size="small" @click="backToEdit">
        {{ sharedMode ? '打开工作台' : '返回编辑' }}
      </el-button>
    </header>

    <p v-if="notice" class="preview__notice">{{ notice }}</p>

    <main class="preview__stage">
      <div class="preview__canvas" :style="{ maxWidth: `${DESKTOP_WIDTH}px` }">
        <LcRenderer v-if="ready" :store="store" :context="context" mode="preview" />
        <p v-else class="preview__empty">正在加载页面…</p>
      </div>
    </main>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref, shallowRef } from 'vue';
import LcRenderer from '../lowCode/core/Renderer';
import { DocumentStore } from '../lowCode/core/document';
import { createContext } from '../lowCode/core/context';
import { createBus } from '../lowCode/core/bus';
import { dispatchAction } from '../lowCode/core/action';
import { registry } from '../lowCode/core/registry';
import { getErrors, normalizeDocument, validateDocument } from '../lowCode/core/index.js';
import { loadDocument } from '../lowCode/editor/persistence';
import { decodeShareToken, readShareToken } from '../lowCode/editor/share';
import { createRequest } from '../lowCode/editor/request';
import basicPage from '../lowCode/demo/basic-page';
import { installBuiltinWidgets } from '../lowCode/widgets/index.js';

const ready = ref(false);
const store = shallowRef(null);
const context = shallowRef(null);
const sharedMode = ref(false);
const notice = ref('');

// 预览宽度固定在桌面档：项目只面向桌面，不提供设备切换
const DESKTOP_WIDTH = 1200;

// 预览页同样具备页面状态与数据源共享
const pageState = reactive({});
const pageSources = reactive({});
const runtime = { context: null };

const title = computed(() => store.value?.root?.props?.title || '页面预览');

onMounted(async () => {
  installBuiltinWidgets(registry);
  await registry.hydrate();
  // 分享链接优先；没有或损坏时回落到本地文档、再回落到示例页
  const shared = await loadSharedDocument();
  store.value = new DocumentStore(shared || loadDocument(registry) || basicPage);
  Object.assign(pageState, store.value.root.state || {});

  const bus = createBus({ getStore: () => store.value, getContext: () => runtime.context });
  runtime.context = createContext({
    env: 'preview',
    state: pageState,
    sources: pageSources,
    bus,
    setState: (patch) => Object.assign(pageState, patch),
    action: (op) => dispatchAction(op, null, store.value, runtime.context),
    request: createRequest({ timeout: 8000 }),
  });
  context.value = runtime.context;
  ready.value = true;
});

// 解码 URL hash 里的文档，并过一遍校验；坏链接不阻断预览
async function loadSharedDocument() {
  const token = readShareToken();
  if (!token) return null;
  const parsed = await decodeShareToken(token);
  if (!parsed) {
    notice.value = '分享链接已损坏，已回落到本地文档';
    return null;
  }
  const doc = normalizeDocument(parsed, registry);
  if (getErrors(validateDocument(doc, registry)).length) {
    notice.value = '分享链接里的页面不合法，已回落到本地文档';
    return null;
  }
  sharedMode.value = true;
  return doc;
}

function backToEdit() {
  window.location.href = '/lowCode';
}
</script>

<style scoped>
.preview {
  display: flex;
  flex-direction: column;
  min-height: 100vh;
  background: #eef1f5;
  color: #1f2328;
  font-family: 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif;
}
.preview__bar {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 10px 20px;
  background: #fff;
  border-bottom: 1px solid #e4e8ee;
}
.preview__title {
  flex: 1;
  font-weight: 600;
}
.preview__badge {
  margin-left: 8px;
  padding: 1px 8px;
  border-radius: 999px;
  background: #eef4ff;
  color: #1677ff;
  font-size: 11px;
  font-weight: 500;
  vertical-align: middle;
}
.preview__notice {
  margin: 0;
  padding: 8px 20px;
  border-bottom: 1px solid #f5d9a8;
  background: #fff9ef;
  color: #b45309;
  font-size: 12px;
}
.preview__stage {
  flex: 1;
  padding: 24px;
  overflow: auto;
}
.preview__canvas {
  margin: 0 auto;
}
.preview__empty {
  padding: 60px 0;
  text-align: center;
  color: #8c959f;
  font-size: 13px;
}
</style>
