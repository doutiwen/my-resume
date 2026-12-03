<template>
  <span class="lc-text" :style="css">{{ displayText }}</span>
</template>

<script setup>
import { computed } from 'vue';
import { styleToCss } from '../../../core/style';

const props = defineProps({
  node: { type: Object, required: true },
  data: { type: null, default: null },
  ctx: { type: Object, default: null },
  mode: { type: String, default: 'preview' },
});

const css = computed(() => styleToCss(props.node.style));

const displayText = computed(() => {
  const raw = props.node.props?.text ?? '';
  // 编辑态保留原始模板，只在预览态做插值
  if (props.mode === 'edit') return raw;
  return props.ctx?.expr ? props.ctx.expr(raw, { data: props.data }) : raw;
});
</script>

<style scoped>
.lc-text {
  display: inline-block;
  line-height: 1.6;
  white-space: pre-wrap;
}
</style>
