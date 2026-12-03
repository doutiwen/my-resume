<template>
  <div class="lc-data-view" :style="css">
    <div class="lc-data-view__head">
      <span>{{ node.props?.title || '数据视图' }}</span>
      <span class="lc-data-view__right">
        <span class="lc-data-view__status" :class="`is-${dataStatus}`">{{ statusText }}</span>
        <button type="button" class="lc-data-view__btn" @click="onRefresh">刷新</button>
      </span>
    </div>

    <div v-if="dataStatus === 'loading'" class="lc-data-view__tip">加载中…</div>
    <div v-else-if="dataStatus === 'error'" class="lc-data-view__tip is-error">
      {{ dataError || '加载失败' }}
    </div>
    <pre v-else class="lc-data-view__body">{{ text }}</pre>
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { styleToCss } from '../../../core/style';

const props = defineProps({
  node: { type: Object, required: true },
  data: { type: null, default: null },
  dataStatus: { type: String, default: 'idle' },
  dataError: { type: String, default: '' },
  onRefresh: { type: Function, default: () => {} },
});

const css = computed(() => styleToCss(props.node.style));

const statusText = computed(() => {
  if (props.dataStatus === 'loading') return '请求中';
  if (props.dataStatus === 'error') return '失败';
  if (props.dataStatus === 'success') return '成功';
  return '未配置';
});

// 限制展示行数，避免大 payload 撑爆画布
const text = computed(() => {
  if (props.data == null) return '暂无数据';
  const maxLines = props.node.props?.maxLines || 12;
  let content;
  try {
    content = typeof props.data === 'string' ? props.data : JSON.stringify(props.data, null, 2);
  } catch {
    content = String(props.data);
  }
  const lines = content.split('\n');
  if (lines.length <= maxLines) return content;
  return `${lines.slice(0, maxLines).join('\n')}\n… 共 ${lines.length} 行`;
});
</script>

<style scoped>
.lc-data-view {
  box-sizing: border-box;
  font-family: ui-monospace, 'SFMono-Regular', Consolas, monospace;
}
.lc-data-view__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 6px;
  opacity: 0.9;
}
.lc-data-view__status {
  padding: 0 6px;
  border-radius: 999px;
  font-size: 10px;
  border: 1px solid currentColor;
  opacity: 0.8;
}
.lc-data-view__status.is-error {
  color: #ff7875;
}
.lc-data-view__status.is-success {
  color: #52c41a;
}
.lc-data-view__right {
  display: flex;
  align-items: center;
  gap: 6px;
}
.lc-data-view__btn {
  padding: 0 6px;
  border: 1px solid currentColor;
  border-radius: 999px;
  background: transparent;
  color: inherit;
  font-size: 10px;
  cursor: pointer;
  opacity: 0.75;
}
.lc-data-view__btn:hover {
  opacity: 1;
}
.lc-data-view__tip {
  opacity: 0.75;
}
.lc-data-view__tip.is-error {
  color: #ff7875;
}
.lc-data-view__body {
  margin: 0;
  white-space: pre-wrap;
  word-break: break-all;
  font-size: inherit;
  line-height: 1.5;
}
</style>
