<template>
  <div class="color-control">
    <el-color-picker
      :model-value="modelValue || null"
      size="small"
      show-alpha
      @update:model-value="emit('update:modelValue', $event || '')"
    />
    <el-input
      :model-value="modelValue"
      size="small"
      placeholder="如 #ffffff"
      @update:model-value="emit('update:modelValue', $event)"
    />
  </div>
</template>

<script setup>
const props = defineProps({
  field: { type: Object, required: true },
  modelValue: { type: String, default: '' },
});
const emit = defineEmits(['update:modelValue']);
</script>

<style scoped>
.color-control {
  display: flex;
  gap: 8px;
  align-items: center;
}
</style>
