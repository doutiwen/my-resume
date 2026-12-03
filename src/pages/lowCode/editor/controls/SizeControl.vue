<template>
  <el-input
    :model-value="displayValue"
    size="small"
    placeholder="如 12 / 12px / 50% / auto"
    @update:model-value="onInput"
  />
</template>

<script setup>
import { computed } from 'vue';

const props = defineProps({
  field: { type: Object, required: true },
  modelValue: { type: [Number, String], default: '' },
});
const emit = defineEmits(['update:modelValue']);

const displayValue = computed(() =>
  props.modelValue == null ? '' : String(props.modelValue),
);

// 纯数字按像素处理，其余字符串原样保存
function onInput(value) {
  if (value === '') return emit('update:modelValue', '');
  if (/^-?\d+(\.\d+)?$/.test(value)) return emit('update:modelValue', Number(value));
  return emit('update:modelValue', value);
}
</script>
