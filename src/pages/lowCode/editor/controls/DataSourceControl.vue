<template>
  <div class="data-source">
    <el-input
      :model-value="modelValue?.name"
      size="small"
      placeholder="数据源名称（供 {{ sources.名称 }} 引用）"
      @update:model-value="patch({ name: $event })"
    />
    <el-select :model-value="kind" size="small" style="width: 100%" @update:model-value="changeKind">
      <el-option label="静态数据" value="static" />
      <el-option label="HTTP 请求" value="http" />
      <el-option label="表达式" value="expr" />
    </el-select>

    <div class="data-source__body">
      <JsonControl
        v-if="kind === 'static'"
        :field="field"
        :model-value="modelValue?.value"
        @update:model-value="patch({ value: $event })"
      />
      <el-input
        v-else-if="kind === 'http'"
        :model-value="modelValue?.url"
        size="small"
        placeholder="接口地址"
        @update:model-value="patch({ url: $event })"
      />
      <el-input
        v-else
        :model-value="modelValue?.expr"
        size="small"
        placeholder="如 {{ data.title }}"
        @update:model-value="patch({ expr: $event })"
      />
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import JsonControl from './JsonControl.vue';

const props = defineProps({
  field: { type: Object, required: true },
  modelValue: { type: Object, default: null },
});
const emit = defineEmits(['update:modelValue']);

const kind = computed(() => props.modelValue?.kind || 'static');

function changeKind(next) {
  emit('update:modelValue', { kind: next });
}

// 局部更新，保留其它字段
function patch(partial) {
  emit('update:modelValue', { ...(props.modelValue || {}), kind: kind.value, ...partial });
}
</script>

<style scoped>
.data-source {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
</style>
