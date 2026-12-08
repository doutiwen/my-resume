import { ref } from 'vue';
import { prefersReducedMotion } from './useReducedMotion';

/**
 * 数字滚动计数
 *
 * 只做一次性动画：触发即计数到目标值后停止，不循环；
 * 开启「减少动效」时直接显示最终值。
 */
export function useCountUp(target, { decimals = 0, duration = 900 } = {}) {
  const display = ref(formatNumber(0, decimals));

  function formatNumber(value, digits) {
    return value.toFixed(digits);
  }

  const start = () => {
    if (prefersReducedMotion()) {
      display.value = formatNumber(target, decimals);
      return;
    }
    const begin = performance.now();
    const step = (now) => {
      const progress = Math.min(1, (now - begin) / duration);
      // easeOutCubic：起步快、收尾稳，读数不至于像计数器在失控
      const eased = 1 - (1 - progress) ** 3;
      display.value = formatNumber(target * eased, decimals);
      if (progress < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };

  return { display, start };
}
