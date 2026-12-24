<template>
  <div class="kv">
    <div v-for="(row, index) in rows" :key="index" class="kv__row">
      <el-input
        :model-value="row.key"
        size="small"
        :placeholder="keyHint"
        @update:model-value="update(index, 'key', $event)"
      />
      <el-input
        :model-value="row.value"
        size="small"
        :placeholder="valueHint"
        @update:model-value="update(index, 'value', $event)"
      />
      <button type="button" class="kv__remove" title="删除" @click="remove(index)">×</button>
    </div>
    <button type="button" class="kv__add" @click="add">+ 添加</button>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { fromKeyValueRows, toKeyValueRows } from '../../core/datasource';

const props = defineProps({
  modelValue: { type: Object, default: null },
  // 作为通用属性控件使用时，字段本身也可以声明占位文案
  field: { type: Object, default: null },
  keyPlaceholder: { type: String, default: '名称' },
  valuePlaceholder: { type: String, default: '值' },
});
const emit = defineEmits(['update:modelValue']);

const keyHint = computed(() => props.field?.keyPlaceholder || props.keyPlaceholder);
const valueHint = computed(() => props.field?.valuePlaceholder || props.valuePlaceholder);

// 行是本地状态：允许先留空键再回来填，不会被对象结构吃掉
const rows = ref(toKeyValueRows(props.modelValue));

watch(
  () => props.modelValue,
  (value) => {
    // 自己发出去的值又回来时保持一致，避免打断正在输入的内容
    if (JSON.stringify(fromKeyValueRows(rows.value)) === JSON.stringify(value || {})) return;
    rows.value = toKeyValueRows(value);
  },
);

function commit(next) {
  rows.value = next;
  emit('update:modelValue', fromKeyValueRows(next));
}

function update(index, field, value) {
  commit(rows.value.map((row, i) => (i === index ? { ...row, [field]: value } : row)));
}

function add() {
  rows.value = [...rows.value, { key: '', value: '' }];
}

function remove(index) {
  commit(rows.value.filter((_, i) => i !== index));
}
</script>

<style scoped>
.kv {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.kv__row {
  display: flex;
  align-items: center;
  gap: 4px;
}
.kv__remove {
  flex: none;
  width: 20px;
  height: 20px;
  padding: 0;
  border: none;
  border-radius: 3px;
  background: transparent;
  color: #8c959f;
  font-size: 14px;
  line-height: 1;
  cursor: pointer;
}
.kv__remove:hover {
  background: #fde8e8;
  color: #cf1322;
}
.kv__add {
  align-self: flex-start;
  padding: 2px 8px;
  border: 1px dashed #d8dee6;
  border-radius: 3px;
  background: transparent;
  color: #57606a;
  font-size: 11px;
  cursor: pointer;
}
.kv__add:hover {
  border-color: #1677ff;
  color: #1677ff;
}
</style>
