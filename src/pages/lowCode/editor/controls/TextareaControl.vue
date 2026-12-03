<template>
  <el-input
    :model-value="modelValue"
    type="textarea"
    :rows="3"
    :placeholder="field.placeholder || ''"
    @update:model-value="emit('update:modelValue', $event)"
  />
</template>

<script setup>
const props = defineProps({
  field: { type: Object, required: true },
  modelValue: { type: String, default: '' },
});
const emit = defineEmits(['update:modelValue']);
</script>
