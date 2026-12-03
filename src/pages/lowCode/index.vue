<template>
  <div class="lc-page">
    <EditorShell v-if="ready" :registry="registry" />
    <div v-else class="lc-page__loading">正在加载组件库…</div>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue';
import EditorShell from './editor/EditorShell.vue';
import { installControls } from './editor/controls/index.js';
import { registry } from './core/registry';
import { installBuiltinWidgets } from './widgets/index.js';

const ready = ref(false);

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
