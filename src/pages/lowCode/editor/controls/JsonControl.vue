<template>
  <div class="json-control">
    <el-input
      :model-value="text"
      type="textarea"
      :rows="4"
      placeholder="JSON"
      @update:model-value="onInput"
    />
    <p v-if="error" class="json-control__error">{{ error }}</p>
  </div>
</template>

<script setup>
import { ref, watch } from 'vue';

const props = defineProps({
  field: { type: Object, required: true },
  modelValue: { type: null, default: null },
});
const emit = defineEmits(['update:modelValue']);

const text = ref(format(props.modelValue));
const error = ref('');

function format(value) {
  if (value == null) return '';
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}

// 外部值变化时同步文本（避免打断正在输入的内容时不覆盖）
watch(
  () => props.modelValue,
  (value) => {
    const next = format(value);
    if (next !== text.value) text.value = next;
  },
);

// 校验通过才向上抛出，非法 JSON 保留原文并提示
function onInput(value) {
  text.value = value;
  if (!value.trim()) {
    error.value = '';
    emit('update:modelValue', null);
    return;
  }
  try {
    const parsed = JSON.parse(value);
    error.value = '';
    emit('update:modelValue', parsed);
  } catch (e) {
    error.value = `JSON 格式错误: ${e.message}`;
  }
}
</script>

<style scoped>
.json-control__error {
  margin: 4px 0 0;
  font-size: 12px;
  color: #cf1322;
}
</style>
