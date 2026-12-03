<template>
  <section class="lc-page" :style="css" :data-title="node.props?.title">
    <slot />
  </section>
</template>

<script setup>
import { computed } from 'vue';
import { styleToCss } from '../../../core/style';

const props = defineProps({
  node: { type: Object, required: true },
});

// 页面至少给一个可视高度，避免空文档时画布塌陷
const css = computed(() => ({
  minHeight: '360px',
  ...styleToCss(props.node.style),
}));
</script>

<style scoped>
.lc-page {
  box-sizing: border-box;
  width: 100%;
  /* 作为自由定位子节点的定位参考 */
  position: relative;
}
</style>
