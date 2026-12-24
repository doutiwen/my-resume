<template>
  <el-drawer
    :model-value="visible"
    title="历史与版本"
    size="420px"
    @update:model-value="emit('update:visible', $event)"
  >
    <div class="history">
      <section class="history__section">
        <p class="history__tip">点击任意一条即可回到该状态，未执行的操作会保留为可重做。</p>

        <ul class="history__list">
          <!-- 初始状态始终可点击 -->
          <li class="history__item" :class="{ 'is-current': !items.length }" @click="jump(0)">
            <span class="history__index">0</span>
            <span class="history__label">初始状态</span>
          </li>
          <li
            v-for="(item, index) in items"
            :key="index"
            class="history__item"
            :class="{ 'is-current': index === items.length - 1 }"
            @click="jump(index + 1)"
          >
            <span class="history__index">{{ index + 1 }}</span>
            <span class="history__label">{{ item.label }}</span>
          </li>
          <!-- 已撤销的操作按时间顺序排在后面，点击可重做到该步 -->
          <li
            v-for="(item, index) in futureItems"
            :key="`future-${index}`"
            class="history__item is-undone"
            @click="jump(items.length + index + 1)"
          >
            <span class="history__index">↷</span>
            <span class="history__label">{{ item.label }}</span>
          </li>
        </ul>

        <p v-if="!items.length && !futureItems.length" class="history__empty">还没有任何操作。</p>
      </section>

      <section class="history__section snapshots">
        <div class="snapshots__head">
          <h4 class="snapshots__title">版本快照</h4>
          <span class="snapshots__count">{{ snapshots.length }}/{{ SNAPSHOT_LIMIT }}</span>
        </div>
        <p class="snapshots__tip">保存当前画布，刷新页面或改坏后都可以回到这里。</p>

        <div class="snapshots__form">
          <el-input
            v-model="name"
            size="small"
            placeholder="版本名称（可留空）"
            @keyup.enter="save"
          />
          <el-button size="small" type="primary" @click="save">保存</el-button>
        </div>

        <ul v-if="snapshots.length" class="snapshots__list">
          <li v-for="snapshot in snapshots" :key="snapshot.id" class="snapshot">
            <div class="snapshot__body">
              <span class="snapshot__name">{{ snapshot.name }}</span>
              <span class="snapshot__meta">
                {{ formatTime(snapshot.savedAt) }} · {{ countNodes(snapshot.doc) }} 个节点
              </span>
            </div>
            <div class="snapshot__actions">
              <button type="button" @click="restore(snapshot)">恢复</button>
              <button type="button" class="is-danger" @click="remove(snapshot)">删除</button>
            </div>
          </li>
        </ul>
        <p v-else class="history__empty">还没有保存的版本。</p>
      </section>
    </div>
  </el-drawer>
</template>

<script setup>
import { computed, ref, shallowRef, toRaw, watch } from 'vue';
import { ElMessage } from 'element-plus';
import { walk } from '../core/tree';
import { listSnapshots, removeSnapshot, saveSnapshot, SNAPSHOT_LIMIT } from './persistence';

const props = defineProps({
  visible: { type: Boolean, default: false },
  history: { type: Object, required: true },
  store: { type: Object, required: true },
  commands: { type: Object, required: true },
  selection: { type: Object, default: null },
});
const emit = defineEmits(['update:visible']);

// 依赖响应式计数：命令执行、撤销后列表自动刷新
const items = computed(() => {
  void props.history.meta.undoCount;
  return props.history.past.map((command) => ({ label: command.label || '操作' }));
});

const futureItems = computed(() => {
  void props.history.meta.redoCount;
  return props.history.future
    .slice()
    .reverse()
    .map((command) => ({ label: command.label || '操作' }));
});

// 跳转到指定步数
function jump(index) {
  props.history.jumpTo(index);
}

const name = ref('');

// 快照里是整份文档，用 shallowRef 避免被 Vue 深度代理后无法 structuredClone
const snapshots = shallowRef([]);

function refresh() {
  snapshots.value = listSnapshots();
}

// 打开抽屉时读取最新快照，避免展示上次打开时的旧列表
watch(
  () => props.visible,
  (visible) => {
    if (visible) refresh();
  },
  { immediate: true },
);

function save() {
  try {
    const entry = saveSnapshot(props.store.root, name.value);
    name.value = '';
    refresh();
    ElMessage.success(`已保存版本「${entry.name}」`);
  } catch (error) {
    ElMessage.error(error?.message || '保存版本失败');
  }
}

function restore(snapshot) {
  props.commands.replaceDocument(toRaw(snapshot.doc), `恢复版本：${snapshot.name}`);
  props.selection?.clear();
  ElMessage.success(`已恢复到「${snapshot.name}」，可用撤销回退`);
}

function remove(snapshot) {
  removeSnapshot(snapshot.id);
  refresh();
  ElMessage.success('版本已删除');
}

function countNodes(doc) {
  let count = 0;
  walk(doc, () => {
    count += 1;
  });
  return count;
}

function formatTime(value) {
  return new Date(value).toLocaleString();
}
</script>

<style scoped>
.history {
  display: flex;
  flex-direction: column;
  gap: 20px;
}
.history__section {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.history__tip {
  margin: 0;
  font-size: 12px;
  color: #8c959f;
  line-height: 1.6;
}
.history__list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.history__item {
  display: grid;
  grid-template-columns: 24px 1fr;
  gap: 8px;
  align-items: center;
  padding: 7px 10px;
  border: 1px solid transparent;
  border-radius: 6px;
  font-size: 13px;
  color: #1f2328;
  cursor: pointer;
}
.history__item:hover {
  background: #f2f6ff;
}
.history__item.is-current {
  border-color: #b6d3ff;
  background: #eef5ff;
  color: #1677ff;
  font-weight: 500;
}
.history__item.is-undone {
  color: #8c959f;
  border-style: dashed;
  border-color: #e4e8ee;
}
.history__index {
  font-family: ui-monospace, monospace;
  font-size: 12px;
  color: inherit;
  text-align: center;
}
.history__label {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.history__empty {
  padding: 20px 0;
  text-align: center;
  font-size: 12px;
  color: #8c959f;
}

/* 版本快照 */
.snapshots {
  padding-top: 16px;
  border-top: 1px solid #e4e8ee;
}
.snapshots__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.snapshots__title {
  margin: 0;
  font-size: 14px;
  font-weight: 600;
  color: #1f2328;
}
.snapshots__count {
  font-size: 11px;
  color: #8c959f;
}
.snapshots__tip {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  color: #8c959f;
}
.snapshots__form {
  display: flex;
  gap: 8px;
}
.snapshots__list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.snapshot {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 10px;
  border: 1px solid #e4e8ee;
  border-radius: 8px;
  background: #fafbfc;
}
.snapshot__body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.snapshot__name {
  overflow: hidden;
  font-size: 13px;
  color: #1f2328;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.snapshot__meta {
  font-size: 11px;
  color: #8c959f;
}
.snapshot__actions {
  display: flex;
  flex-shrink: 0;
  gap: 4px;
}
.snapshot__actions button {
  padding: 3px 8px;
  border: 1px solid #d0d7de;
  border-radius: 5px;
  background: #fff;
  color: #57606a;
  font-size: 11px;
  cursor: pointer;
}
.snapshot__actions button:hover {
  border-color: #1677ff;
  color: #1677ff;
}
.snapshot__actions button.is-danger:hover {
  border-color: #cf1322;
  color: #cf1322;
}
</style>
