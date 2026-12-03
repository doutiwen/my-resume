<template>
  <div class="lc-page">
    <Landing v-if="ready && view === 'landing'" @enter="enterEditor" />
    <EditorShell
      v-else-if="ready"
      :registry="registry"
      :intent="intent"
      @back-home="backHome"
      @intent-done="intent = ''"
    />
    <div v-else class="lc-page__loading">正在加载组件库…</div>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue';
import Landing from './Landing.vue';
import EditorShell from './editor/EditorShell.vue';
import { installControls } from './editor/controls/index.js';
import { registry } from './core/registry';
import { installBuiltinWidgets } from './widgets/index.js';

const ready = ref(false);
// 访问过编辑器的用户直接进编辑器，首次访问先看首页
const view = ref(readVisited() ? 'editor' : 'landing');
// 首页带来的意图：single-node / export，编辑器消费后立即清空
const intent = ref('');

function readVisited() {
  try {
    return localStorage.getItem('lc-visited') === '1';
  } catch {
    return false;
  }
}

function enterEditor(nextIntent = '') {
  intent.value = nextIntent;
  view.value = 'editor';
  try {
    localStorage.setItem('lc-visited', '1');
  } catch {
    // 隐私模式下写入失败不影响使用
  }
}

function backHome() {
  intent.value = '';
  view.value = 'landing';
}

onMounted(async () => {
  // 组件与控件都走注册表：本地内置与未来远端来源共用同一协议
  installBuiltinWidgets(registry);
  await registry.hydrate();
  installControls();
  ready.value = true;
});
</script>

<style scoped>
.lc-page {
  height: 100vh;
}
.lc-page__loading {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100vh;
  color: #57606a;
  font-size: 14px;
}
</style>
