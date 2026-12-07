import { ref, watch } from 'vue';

const STORAGE_KEY = 'ds-theme';
const THEMES = ['dark', 'light'];

// 首屏防闪脚本（index.html）会先把主题写到 <html>，这里优先读它，避免水合后颜色跳变
const readTheme = () => {
  const fromDom = document.documentElement.getAttribute('data-theme');
  if (THEMES.includes(fromDom)) return fromDom;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (THEMES.includes(saved)) return saved;
  } catch (e) {
    /* 隐私模式下 localStorage 不可用，直接退回默认暗色 */
  }
  return 'dark';
};

// 主题是全局单例：多个组件同时切换开关时状态一致
const theme = ref(readTheme());

watch(
  theme,
  (val) => {
    document.documentElement.setAttribute('data-theme', val);
    try {
      localStorage.setItem(STORAGE_KEY, val);
    } catch (e) {
      /* 写入失败不影响本次切换 */
    }
  },
  { immediate: true },
);

export function useTheme() {
  // 设置具体主题；切换是二值的，由分段控件直接给出目标值
  const setTheme = (val) => {
    if (THEMES.includes(val)) theme.value = val;
  };

  return { theme, setTheme };
}
