<template>
  <el-input
    :model-value="modelValue"
    :placeholder="field.placeholder || ''"
    size="small"
    @update:model-value="emit('update:modelValue', $event)"
  />
</template>

<script setup>
const props = defineProps({
  field: { type: Object, required: true },
  modelValue: { type: [String, Number], default: '' },
});
const emit = defineEmits(['update:modelValue']);
</script>
