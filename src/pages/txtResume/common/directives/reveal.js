import { prefersReducedMotion } from '../composables/useReducedMotion';

/**
 * v-reveal：进入视口时淡入上移，只触发一次
 *
 * 用 IntersectionObserver 而不是滚动监听，避免大量元素各自计算位置；
 * 元素一旦显现就断开观察，回滚不会重复播放。
 */
export const reveal = {
  mounted(el, binding) {
    // 减少动效模式下直接呈现，不做任何位移
    if (prefersReducedMotion() || binding.value === false) {
      el.classList.add('is-revealed');
      return;
    }

    el.classList.add('reveal');

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          el.classList.add('is-revealed');
          observer.disconnect();
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -8% 0px' },
    );

    observer.observe(el);
    el.__revealObserver = observer;
  },

  unmounted(el) {
    if (el.__revealObserver) {
      el.__revealObserver.disconnect();
      delete el.__revealObserver;
    }
  },
};
