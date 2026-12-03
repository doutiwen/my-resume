<template>
  <el-drawer
    :model-value="visible"
    title="文档 JSON"
    size="520px"
    @update:model-value="emit('update:visible', $event)"
  >
    <div class="json-drawer">
      <p class="json-drawer__tip">
        直接编辑 JSON 后点击「应用」。非法内容不会写入画布，避免把页面改坏。
      </p>

      <el-input
        :model-value="text"
        type="textarea"
        :rows="20"
        spellcheck="false"
        class="json-drawer__editor"
        @update:model-value="onType"
      />

      <p v-if="error" class="json-drawer__error">{{ error }}</p>
      <ul v-if="issues.length" class="json-drawer__issues">
        <li v-for="(issue, index) in issues" :key="index">
          {{ issue.path }}：{{ issue.message }}
        </li>
      </ul>

      <div class="json-drawer__actions">
        <el-button size="small" @click="refresh">重置</el-button>
        <el-button size="small" type="primary" @click="apply">应用到画布</el-button>
      </div>
    </div>
  </el-drawer>
</template>

<script setup>
import { ref, watch } from 'vue';
import { getErrors, validateDocument } from '../core/validate';

const props = defineProps({
  visible: { type: Boolean, default: false },
  store: { type: Object, required: true },
  commands: { type: Object, required: true },
  registry: { type: Object, required: true },
});
const emit = defineEmits(['update:visible']);

const text = ref('');
const error = ref('');
const issues = ref([]);
const dirty = ref(false);

function refresh() {
  text.value = JSON.stringify(props.store.root, null, 2);
  error.value = '';
  issues.value = [];
  dirty.value = false;
}

// 打开抽屉时同步文档，未手动编辑时跟随文档变化
watch(
  () => props.visible,
  (visible) => {
    if (visible) refresh();
  },
);

watch(
  () => props.store.meta.version,
  () => {
    if (props.visible && !dirty.value) refresh();
  },
);

function onType(value) {
  text.value = value;
  dirty.value = true;
}

function apply() {
  let parsed;
  try {
    parsed = JSON.parse(text.value);
  } catch (e) {
    error.value = `JSON 解析失败：${e.message}`;
    issues.value = [];
    return;
  }

  const problems = getErrors(validateDocument(parsed, props.registry));
  if (problems.length) {
    error.value = `校验未通过，共 ${problems.length} 个问题`;
    issues.value = problems.slice(0, 8);
    return;
  }

  props.commands.replaceDocument(parsed, 'JSON 应用');
  error.value = '';
  issues.value = [];
  dirty.value = false;
  refresh();
}
</script>

<style scoped>
.json-drawer {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.json-drawer__tip {
  margin: 0;
  font-size: 12px;
  color: #8c959f;
}
.json-drawer__editor :deep(textarea) {
  font-family: ui-monospace, 'SFMono-Regular', Consolas, monospace;
  font-size: 12px;
  line-height: 1.6;
}
.json-drawer__error {
  margin: 0;
  font-size: 12px;
  color: #cf1322;
}
.json-drawer__issues {
  margin: 0;
  padding-left: 18px;
  max-height: 120px;
  overflow: auto;
  font-size: 12px;
  color: #cf1322;
}
.json-drawer__actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
</style>
