import { onMounted, onUnmounted, ref } from 'vue';

/**
 * 大屏等比缩放
 * 设计稿固定 1920×1080，按窗口取较小比例整体缩放，
 * 既能铺满 16:9，也不会在超宽/竖屏下把布局拉散。
 */
export function useScreenScale(width = 1920, height = 1080) {
  const scale = ref(1);

  const update = () => {
    scale.value = Math.min(window.innerWidth / width, window.innerHeight / height);
  };

  onMounted(() => {
    update();
    window.addEventListener('resize', update);
  });

  onUnmounted(() => {
    window.removeEventListener('resize', update);
  });

  return { scale, designWidth: width, designHeight: height };
}
