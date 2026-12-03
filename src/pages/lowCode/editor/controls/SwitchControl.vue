<template>
  <el-switch
    :model-value="Boolean(modelValue)"
    size="small"
    @update:model-value="emit('update:modelValue', $event)"
  />
</template>

<script setup>
const props = defineProps({
  field: { type: Object, required: true },
  modelValue: { type: [Boolean, String, Number], default: false },
});
const emit = defineEmits(['update:modelValue']);
</script>
