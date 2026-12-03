<template>
  <div class="lc-box" :style="css">
    <slot />
  </div>
</template>

<script setup>
import { computed } from 'vue';
import { styleToCss } from '../../../core/style';

const props = defineProps({
  node: { type: Object, required: true },
});

const css = computed(() => ({
  // 空容器给一个最小高度，方便拖拽定位
  minHeight: '48px',
  ...styleToCss(props.node.style),
}));
</script>

<style scoped>
.lc-box {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 8px;
  /* 作为自由定位子节点的定位参考 */
  position: relative;
}
</style>
