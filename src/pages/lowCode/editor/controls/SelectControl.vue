<template>
  <el-select
    :model-value="modelValue"
    size="small"
    style="width: 100%"
    placeholder="请选择"
    @update:model-value="emit('update:modelValue', $event)"
  >
    <el-option
      v-for="option in field.options || []"
      :key="String(option.value)"
      :label="option.label"
      :value="option.value"
    />
  </el-select>
</template>

<script setup>
const props = defineProps({
  field: { type: Object, required: true },
  modelValue: { type: [String, Number, Boolean], default: '' },
});
const emit = defineEmits(['update:modelValue']);
</script>
