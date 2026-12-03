<template>
  <el-drawer
    :model-value="visible"
    title="事件日志"
    size="440px"
    @update:model-value="emit('update:visible', $event)"
  >
    <div class="log">
      <div class="log__bar">
        <span>共 {{ items.length }} 条</span>
        <el-button size="small" @click="clear">清空</el-button>
      </div>

      <ul class="log__list">
        <li v-for="(item, index) in items" :key="index" class="log__item" :class="`is-${item.kind}`">
          <span class="log__time">{{ formatTime(item.at) }}</span>
          <span class="log__label">{{ item.label }}</span>
          <span class="log__detail">{{ item.from || '-' }} → {{ item.target || '-' }}</span>
        </li>
      </ul>

      <p v-if="!items.length" class="log__empty">暂无日志。点击画布上的按钮或触发事件后再看。</p>
    </div>
  </el-drawer>
</template>

<script setup>
import { computed } from 'vue';
import { clearLog, eventLog } from '../core/event-log';

defineProps({
  visible: { type: Boolean, default: false },
});
const emit = defineEmits(['update:visible']);

const items = computed(() => eventLog.items);

function formatTime(at) {
  const date = new Date(at);
  const pad = (num) => String(num).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function clear() {
  clearLog();
}
</script>

<style scoped>
.log {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.log__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  color: #8c959f;
}
.log__list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.log__item {
  display: grid;
  grid-template-columns: 64px 88px 1fr;
  gap: 8px;
  align-items: center;
  padding: 6px 8px;
  border-left: 2px solid #d0d7de;
  background: #fafbfc;
  border-radius: 4px;
  font-size: 12px;
  color: #3d444d;
}
.log__item.is-message {
  border-left-color: #1677ff;
}
.log__item.is-request {
  border-left-color: #52c41a;
}
.log__item.is-warn {
  border-left-color: #fa8c16;
}
.log__time {
  color: #8c959f;
  font-family: ui-monospace, monospace;
}
.log__label {
  font-weight: 500;
}
.log__detail {
  color: #57606a;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.log__empty {
  padding: 24px 0;
  text-align: center;
  font-size: 12px;
  color: #8c959f;
}
</style>
