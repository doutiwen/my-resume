<template>
  <div class="preview">
    <header class="preview__bar">
      <div class="preview__title">{{ title }}</div>

      <div class="preview__devices">
        <button
          v-for="device in devices"
          :key="device.label"
          type="button"
          :class="{ active: width === device.width }"
          @click="width = device.width"
        >
          {{ device.label }}
        </button>
      </div>

      <el-button size="small" @click="backToEdit">返回编辑</el-button>
    </header>

    <main class="preview__stage">
      <div class="preview__canvas" :style="{ maxWidth: `${width}px` }">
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
import { loadDocument } from '../lowCode/editor/persistence';
import { createRequest } from '../lowCode/editor/request';
import basicPage from '../lowCode/demo/basic-page';
import { installBuiltinWidgets } from '../lowCode/widgets/index.js';

const ready = ref(false);
const store = shallowRef(null);
const context = shallowRef(null);
const width = ref(1200);

// 预览页同样具备页面状态与数据源共享
const pageState = reactive({});
const pageSources = reactive({});
const runtime = { context: null };

const devices = [
  { label: '桌面', width: 1200 },
  { label: '平板', width: 768 },
  { label: '手机', width: 375 },
];

const title = computed(() => store.value?.root?.props?.title || '页面预览');

onMounted(async () => {
  installBuiltinWidgets(registry);
  await registry.hydrate();
  // 预览读取本地已保存的文档，没有则回落到示例页
  store.value = new DocumentStore(loadDocument(registry) || basicPage);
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
.preview__devices {
  display: flex;
  gap: 4px;
  padding: 2px;
  border: 1px solid #e4e8ee;
  border-radius: 999px;
}
.preview__devices button {
  padding: 4px 12px;
  border: none;
  border-radius: 999px;
  background: transparent;
  font-size: 12px;
  color: #57606a;
  cursor: pointer;
}
.preview__devices button.active {
  background: #1677ff;
  color: #fff;
}
.preview__stage {
  flex: 1;
  padding: 24px;
  overflow: auto;
}
.preview__canvas {
  margin: 0 auto;
  transition: max-width 0.2s ease;
}
.preview__empty {
  padding: 60px 0;
  text-align: center;
  color: #8c959f;
  font-size: 13px;
}
</style>
