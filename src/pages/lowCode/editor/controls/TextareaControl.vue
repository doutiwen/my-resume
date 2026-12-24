<template>
  <el-input
    :model-value="modelValue"
    type="textarea"
    :rows="3"
    :placeholder="field.placeholder || ''"
    @update:model-value="emit('update:modelValue', $event)"
    @click="onCaret"
    @keyup="onCaret"
    @select="onCaret"
  />
</template>

<script setup>
import { trackInsertion } from '../insertion-point';

const props = defineProps({
  field: { type: Object, required: true },
  modelValue: { type: String, default: '' },
});
const emit = defineEmits(['update:modelValue']);

// 记录光标：面板里的数据源向导据此把字段引用插到用户正在写的位置
const onCaret = (event) => trackInsertion(props.field)(event);
</script>
