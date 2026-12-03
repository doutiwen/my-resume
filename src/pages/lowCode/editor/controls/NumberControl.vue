<template>
  <el-input-number
    :model-value="normalized"
    :min="field.min"
    :max="field.max"
    :step="field.step || 1"
    size="small"
    controls-position="right"
    style="width: 100%"
    @update:model-value="emit('update:modelValue', $event)"
  />
</template>

<script setup>
import { computed } from 'vue';

const props = defineProps({
  field: { type: Object, required: true },
  modelValue: { type: [Number, String], default: undefined },
});
const emit = defineEmits(['update:modelValue']);

// 空值不传 undefined，避免 el-input-number 报警
const normalized = computed(() =>
  typeof props.modelValue === 'number' ? props.modelValue : undefined,
);
</script>
