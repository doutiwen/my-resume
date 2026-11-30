<template>
  <!--
    全屏过渡遮罩：挂在 app.vue 里，不随页面切换而卸载
    生命周期：
      1. 首页点击行星 → store.start() → active=true → 过渡组件淡入（0.5s）
      2. 首页延时 520ms 后 router.push → 本组件监听到路由变化
      3. 再等 120ms（等目标页首帧绘制）→ store.reset() → 淡出（0.5s）
  -->
  <Transition name="warp">
    <div v-if="store.active" class="warp-overlay" :style="{ '--warp-color': store.color }">
      <div class="warp-flash"></div>
    </div>
  </Transition>
</template>

<script setup name="TransitionOverlay">
  import { watch } from 'vue';
  import { useRoute } from 'vue-router';
  import useTransitionStore from '@/store/transition.js';

  const store = useTransitionStore();
  const route = useRoute();

  // 保存定时器 id：连续切换时先清掉上一次，避免重复 reset
  let timer = null;

  // 路由切换完成后延迟一点再淡出，避免新页面还没挂载就露出黑屏
  watch(
    () => route.fullPath,
    () => {
      if (!store.active) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => store.reset(), 120);
    }
  );
</script>

<style lang="scss" scoped>
  .warp-overlay {
    position: fixed;
    inset: 0;
    z-index: 9999;
    overflow: hidden;
    background: var(--warp-color);
  }

  /* 中心白光：切换瞬间从行星位置扩散，模拟被星球吞没 */
  .warp-flash {
    position: absolute;
    inset: 0;
    background: radial-gradient(circle at 50% 50%, rgba(255, 255, 255, 0.9), rgba(255, 255, 255, 0) 62%);
    opacity: 0.55;
    transform: scale(0.35);
    animation: warp-flash 0.7s ease-out forwards;
  }

  .warp-enter-active,
  .warp-leave-active {
    transition: opacity 0.5s ease-in-out;
  }

  .warp-enter-from,
  .warp-leave-to {
    opacity: 0;
  }

  @keyframes warp-flash {
    to {
      opacity: 0.08;
      transform: scale(1.8);
    }
  }
</style>
