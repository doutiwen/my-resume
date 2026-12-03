<template>
  <el-drawer
    :model-value="visible"
    title="渲染性能"
    size="360px"
    @update:model-value="emit('update:visible', $event)"
  >
    <div class="perf">
      <div class="perf__cards">
        <div class="perf__card">
          <span>最近一次更新</span>
          <b>{{ perf.lastBatchCount }}</b>
          <em>个节点</em>
        </div>
        <div class="perf__card">
          <span>单次耗时</span>
          <b>{{ lastMs }}</b>
          <em>ms</em>
        </div>
        <div class="perf__card">
          <span>累计渲染</span>
          <b>{{ perf.totalRenders }}</b>
          <em>次</em>
        </div>
      </div>

      <h4 class="perf__title">渲染次数 Top5</h4>
      <ul class="perf__list">
        <li v-for="item in top" :key="item.id" class="perf__item">
          <span class="perf__name">{{ item.type }}</span>
          <span class="perf__id">{{ item.id }}</span>
          <b>{{ item.count }}</b>
        </li>
      </ul>
      <p v-if="!top.length" class="perf__empty">还没有渲染记录。</p>

      <div class="perf__actions">
        <el-button size="small" @click="resetPerf()">重置统计</el-button>
      </div>
    </div>
  </el-drawer>
</template>

<script setup>
import { computed } from 'vue';
import { perf, resetPerf } from '../core/perf';

const props = defineProps({
  visible: { type: Boolean, default: false },
  store: { type: Object, required: true },
});
const emit = defineEmits(['update:visible']);

const lastMs = computed(() => Number(perf.lastBatchMs || 0).toFixed(1));

// 依赖累计渲染次数，每次渲染后重新排序
const top = computed(() => {
  void perf.totalRenders;
  return Object.entries(perf.renderCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([id, count]) => ({
      id,
      count,
      type: props.store.getNode(id)?.type || '已删除',
    }));
});
</script>

<style scoped>
.perf {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.perf__cards {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}
.perf__card {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px;
  border: 1px solid #e4e8ee;
  border-radius: 8px;
  background: #fafbfc;
}
.perf__card span {
  font-size: 12px;
  color: #8c959f;
}
.perf__card b {
  font-size: 20px;
  color: #1677ff;
  line-height: 1.2;
}
.perf__card em {
  font-style: normal;
  font-size: 11px;
  color: #8c959f;
}
.perf__title {
  margin: 4px 0 0;
  font-size: 13px;
  font-weight: 600;
  color: #1f2328;
}
.perf__list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.perf__item {
  display: grid;
  grid-template-columns: 96px 1fr 40px;
  gap: 8px;
  align-items: center;
  padding: 6px 8px;
  border-radius: 6px;
  background: #fafbfc;
  font-size: 12px;
  color: #3d444d;
}
.perf__name {
  font-weight: 500;
}
.perf__id {
  font-family: ui-monospace, monospace;
  color: #8c959f;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.perf__item b {
  color: #1677ff;
  text-align: right;
}
.perf__empty {
  padding: 12px 0;
  text-align: center;
  font-size: 12px;
  color: #8c959f;
}
.perf__actions {
  display: flex;
  justify-content: flex-end;
}
</style>
