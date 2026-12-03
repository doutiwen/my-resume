<template>
  <div class="field-row">
    <div class="field-row__label">{{ field.label }}</div>
    <component
      :is="control"
      v-if="control"
      :field="field"
      :model-value="modelValue"
      :extra="extra"
      @update:model-value="emit('update:modelValue', $event)"
    />
    <div v-else class="field-row__missing">缺少控件：{{ field.control }}</div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { controls } from '../core/index.js';

const props = defineProps({
  field: { type: Object, required: true },
  modelValue: { type: null, default: null },
  extra: { type: Object, default: () => ({}) },
});
const emit = defineEmits(['update:modelValue']);

// 控件由注册表提供，面板不认识具体实现
const control = computed(() => controls.get(props.field?.control));
</script>

<style scoped>
.field-row {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 10px;
}
.field-row__label {
  font-size: 12px;
  color: #57606a;
}
.field-row__missing {
  font-size: 12px;
  color: #cf1322;
}
</style>
