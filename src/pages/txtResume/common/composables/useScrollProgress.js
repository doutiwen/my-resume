import { onBeforeUnmount, onMounted } from 'vue';

/**
 * 元素在视口中的滚动进度（0~1）
 *
 * 用 rAF 合并滚动事件，避免每个 scroll 都触发 3D 相机更新；
 * 进度定义：元素顶部刚进入视口为 0，元素底部离开视口为 1。
 */
export function useScrollProgress(targetRef, onChange) {
  let rafId = 0;

  const compute = () => {
    const el = targetRef.value;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const viewport = window.innerHeight || 1;
    // 可滚动距离不足一屏时按 0 处理，避免出现除零
    const scrollable = Math.max(1, rect.height - viewport);
    const progress = Math.min(1, Math.max(0, -rect.top / scrollable));
    onChange(progress);
  };

  const onScroll = () => {
    if (rafId) return;
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      compute();
    });
  };

  onMounted(() => {
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    compute();
  });

  onBeforeUnmount(() => {
    if (rafId) cancelAnimationFrame(rafId);
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('resize', onScroll);
  });

  return { recompute: compute };
}
