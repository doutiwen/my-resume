<template>
  <div class="col-editor">
    <div v-for="(row, index) in rows" :key="index" class="col-editor__row">
      <div class="col-editor__line">
        <el-input
          :model-value="row.key"
          size="small"
          placeholder="字段名，如 name / user.city"
          class="col-editor__grow"
          @update:model-value="update(index, 'key', $event)"
        />
        <button type="button" class="col-editor__remove" title="删除该列" @click="remove(index)">×</button>
      </div>
      <div class="col-editor__line">
        <el-input
          :model-value="row.title"
          size="small"
          placeholder="列名"
          class="col-editor__grow"
          @update:model-value="update(index, 'title', $event)"
        />
        <el-select
          :model-value="row.align || 'left'"
          size="small"
          class="col-editor__align"
          @update:model-value="update(index, 'align', $event)"
        >
          <el-option label="左" value="left" />
          <el-option label="中" value="center" />
          <el-option label="右" value="right" />
        </el-select>
        <el-input
          :model-value="row.width === '' ? '' : String(row.width ?? '')"
          size="small"
          placeholder="宽"
          class="col-editor__width"
          @update:model-value="update(index, 'width', $event)"
        />
      </div>
    </div>

    <div class="col-editor__actions">
      <el-button size="small" text type="primary" @click="add">+ 列</el-button>
      <el-button size="small" text @click="generate">从数据源生成</el-button>
    </div>
    <p v-if="hint" class="col-editor__hint">{{ hint }}</p>
  </div>
</template>

<script setup>
import { ref, watch } from 'vue';
import { inferColumns, parseSample } from '../../core/datasource';

const props = defineProps({
  field: { type: Object, required: true },
  modelValue: { type: Array, default: () => [] },
  // 面板注入：data 是当前节点的数据源绑定，用于推断列
  extra: { type: Object, default: () => ({}) },
});
const emit = defineEmits(['update:modelValue']);

const hint = ref('');

// 行是本地状态：允许先留空字段名，再把行补齐
const rows = ref(normalize(props.modelValue));

function normalize(value) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((col) => col && typeof col === 'object')
    .map((col) => ({
      key: String(col.key ?? ''),
      title: String(col.title ?? ''),
      align: ['left', 'center', 'right'].includes(col.align) ? col.align : 'left',
      width: col.width == null || col.width === '' ? '' : col.width,
    }));
}

// 写回文档：字段名为空的行不落库，与表格渲染时的过滤保持一致
function toColumns(list) {
  return list
    .filter((row) => String(row.key || '').trim())
    .map((row) => {
      const col = { key: row.key.trim(), title: String(row.title || '').trim() || row.key.trim() };
      if (String(row.width ?? '') !== '') {
        const width = Number(row.width);
        col.width = Number.isFinite(width) && width > 0 ? width : row.width;
      }
      if (row.align && row.align !== 'left') col.align = row.align;
      return col;
    });
}

watch(
  () => props.modelValue,
  (value) => {
    // 自己发出去的值再回来时保持一致，避免打断正在输入的字段名
    if (JSON.stringify(toColumns(rows.value)) === JSON.stringify(Array.isArray(value) ? value : [])) {
      return;
    }
    rows.value = normalize(value);
  },
);

function commit(next) {
  rows.value = next;
  emit('update:modelValue', toColumns(next));
}

function update(index, field, value) {
  commit(rows.value.map((row, i) => (i === index ? { ...row, [field]: value } : row)));
}

function add() {
  rows.value = [...rows.value, { key: '', title: '', align: 'left', width: '' }];
}

function remove(index) {
  commit(rows.value.filter((_, i) => i !== index));
}

// 数据源 → 列：静态值直接取，HTTP 取示例响应（与数据源向导共用同一份样本）
function sampleOf(binding) {
  if (!binding || typeof binding !== 'object') return null;
  if (binding.kind === 'static') return binding.value;
  if (binding.kind === 'http') {
    const parsed = parseSample(binding.sample);
    return parsed.ok ? parsed.value : null;
  }
  return null;
}

function generate() {
  const columns = inferColumns(sampleOf(props.extra?.data));
  if (!columns.length) {
    hint.value = '当前节点还没有可推断的示例数据，先在「数据」分区粘贴示例响应或点「试请求」';
    return;
  }
  hint.value = `已按数据源生成 ${columns.length} 列`;
  commit(columns.map((col) => ({ ...col, align: 'left', width: '' })));
}
</script>

<style scoped>
.col-editor {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.col-editor__row {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding: 6px;
  border: 1px solid #e4e8ee;
  border-radius: 4px;
  background: #fafbfc;
}
.col-editor__line {
  display: flex;
  align-items: center;
  gap: 4px;
}
.col-editor__grow {
  flex: 1;
  min-width: 0;
}
.col-editor__align {
  width: 64px;
  flex: none;
}
.col-editor__width {
  width: 56px;
  flex: none;
}
.col-editor__remove {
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
.col-editor__remove:hover {
  background: #fde8e8;
  color: #cf1322;
}
.col-editor__actions {
  display: flex;
  gap: 4px;
}
.col-editor__hint {
  margin: 0;
  font-size: 11px;
  line-height: 1.5;
  color: #8c959f;
}
</style>
