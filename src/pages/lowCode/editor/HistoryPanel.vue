<template>
  <el-drawer
    :model-value="visible"
    title="操作历史"
    size="360px"
    @update:model-value="emit('update:visible', $event)"
  >
    <div class="history">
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
    </div>
  </el-drawer>
</template>

<script setup>
import { computed } from 'vue';

const props = defineProps({
  visible: { type: Boolean, default: false },
  history: { type: Object, required: true },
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
</script>

<style scoped>
.history {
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
  padding: 24px 0;
  text-align: center;
  font-size: 12px;
  color: #8c959f;
}
</style>
