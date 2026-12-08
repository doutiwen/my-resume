<template>
  <div class="lc-if" :style="css">
    <!-- 编辑态给出条件提示，避免"内容为何不显示"难以排查 -->
    <span v-if="showBadge" class="lc-if__badge">条件 · {{ condition }}</span>
    <slot v-if="visible" />
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { styleToCss } from '../../../core/style';

const props = defineProps({
  node: { type: Object, required: true },
  ctx: { type: Object, default: null },
  mode: { type: String, default: 'preview' },
});

const css = computed(() => styleToCss(props.node.style));
const condition = computed(() => String(props.node.props?.when || '').trim());

// 条件留空时默认显示，避免误把整块内容藏起来
const visible = computed(() => {
  if (props.mode === 'edit') return true;
  if (!condition.value) return true;
  return Boolean(props.ctx?.evaluate(condition.value));
});

const showBadge = computed(() => props.mode === 'edit' && Boolean(condition.value));
</script>

<style scoped>
.lc-if {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 8px;
  position: relative;
}
.lc-if__badge {
  align-self: flex-start;
  padding: 1px 6px;
  border: 1px dashed #b9c6d8;
  border-radius: 4px;
  font-size: 11px;
  color: #57606a;
  font-family: ui-monospace, Consolas, monospace;
}
</style>
