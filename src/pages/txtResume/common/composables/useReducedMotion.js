import { onBeforeUnmount, onMounted, ref } from 'vue';

/**
 * 系统「减少动效」偏好
 * CSS 动画与 Three 场景共用同一判定，避免两边节奏不一致。
 */
let mediaQuery = null;

export const prefersReducedMotion = () => {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  if (!mediaQuery) mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  return mediaQuery.matches;
};

export function useReducedMotion() {
  const reduced = ref(prefersReducedMotion());

  const sync = (event) => {
    reduced.value = event.matches;
  };

  onMounted(() => {
    if (!mediaQuery) mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    mediaQuery.addEventListener('change', sync);
  });

  onBeforeUnmount(() => {
    if (mediaQuery) mediaQuery.removeEventListener('change', sync);
  });

  return reduced;
}
