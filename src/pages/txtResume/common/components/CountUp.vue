<template>
  <span class="count-up">{{ display }}</span>
</template>

<script setup>
  import { onMounted } from 'vue';
  import { useCountUp } from '../composables/useCountUp';

  const props = defineProps({
    value: { type: Number, required: true },
    decimals: { type: Number, default: 0 },
    duration: { type: Number, default: 900 },
  });

  const { display, start } = useCountUp(props.value, {
    decimals: props.decimals,
    duration: props.duration,
  });

  // 首屏指标挂载即计数，不等待滚动
  onMounted(start);
</script>

<style scoped lang="scss">
  .count-up {
    font-variant-numeric: tabular-nums;
  }
</style>
