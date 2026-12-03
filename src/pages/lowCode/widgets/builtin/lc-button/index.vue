<template>
  <button
    class="lc-button"
    :class="`lc-button--${node.props?.variant || 'primary'}`"
    :style="css"
    type="button"
    @click="onEvent('click')"
  >
    {{ text }}
  </button>
</template>

<script setup>
import { computed } from 'vue';
import { styleToCss } from '../../../core/style';

const props = defineProps({
  node: { type: Object, required: true },
  mode: { type: String, default: 'preview' },
  onEvent: { type: Function, default: () => {} },
});

const css = computed(() => styleToCss(props.node.style));
const text = computed(() => props.node.props?.text || '按钮');
</script>

<style scoped>
.lc-button {
  align-self: flex-start;
  padding: 8px 16px;
  border: 1px solid transparent;
  border-radius: 6px;
  font-size: 14px;
  line-height: 1.4;
  cursor: pointer;
  transition: opacity 0.15s ease;
}
.lc-button:hover {
  opacity: 0.86;
}
.lc-button--primary {
  background: #1677ff;
  color: #fff;
}
.lc-button--default {
  background: #fff;
  border-color: #d0d7de;
  color: #1f2328;
}
.lc-button--text {
  background: transparent;
  color: #1677ff;
  padding: 8px 4px;
}
</style>
