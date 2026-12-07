// 生态模板：UI 组件库、样式方案、国际化、图表容器

// ===== 全局样式 =====
// 各框架模板共用的布局样式，保证生成的项目打开就有基本排版
function shellCss() {
  return `* {
  box-sizing: border-box;
}

:root {
  --app-bg: #f4f7fb;
  --app-fg: #1f2a37;
  --app-accent: #2563eb;
  --app-border: #e3e9f2;
}

body {
  margin: 0;
  font-family: 'Microsoft YaHei', 'PingFang SC', Helvetica, Arial, sans-serif;
  background: var(--app-bg);
  color: var(--app-fg);
}

.app-shell {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

.app-header {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 20px;
  background: #fff;
  border-bottom: 1px solid var(--app-border);
}

.app-logo {
  width: 28px;
  height: 28px;
}

.app-nav {
  margin-left: auto;
  display: flex;
  gap: 16px;
}

.app-nav a {
  color: var(--app-fg);
  text-decoration: none;
}

.app-nav a.active,
.app-nav a.router-link-active {
  color: var(--app-accent);
}

.app-main {
  flex: 1;
  padding: 24px;
}

.login-view {
  max-width: 320px;
  margin: 80px auto;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.about-view {
  max-width: 720px;
}
`;
}

// SCSS 变量文件
export function stylesScssVariables() {
  return `// 全局设计变量：颜色、圆角、间距集中在这里
$color-primary: #2563eb;
$color-text: #1f2a37;
$color-border: #e3e9f2;
$radius-card: 8px;
$space-page: 24px;
`;
}

// SCSS 入口
export function stylesScss() {
  return `@use './variables' as *;

${shellCss()}
`;
}

// 原生 CSS 入口
export function stylesCss() {
  return `${shellCss()}
`;
}

// Tailwind 入口
export function stylesTailwind() {
  return `@tailwind base;
@tailwind components;
@tailwind utilities;

${shellCss()}
`;
}

// Tailwind 配置（CJS，避免和 ESM 包类型冲突）
export function tailwindConfig() {
  return `/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./index.html', './src/**/*.{vue,js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        brand: '#2563eb',
      },
    },
  },
  plugins: [],
};
`;
}

// PostCSS 配置
export function postcssConfig() {
  return `module.exports = {
  plugins: {
    tailwindcss: {},
    autoprefixer: {},
  },
};
`;
}

// ===== 国际化 =====
export function localesZh() {
  return `export default {
  app: {
    title: '我的应用',
  },
  nav: {
    home: '首页',
    about: '关于',
  },
};
`;
}

export function localesEn() {
  return `export default {
  app: {
    title: 'My App',
  },
  nav: {
    home: 'Home',
    about: 'About',
  },
};
`;
}

// Vue 国际化入口
export function i18nVue() {
  return `import { createI18n } from 'vue-i18n';
import zhCN from './zh-CN';
import enUS from './en-US';

// legacy: false 启用组合式 API；默认中文，英文作为兜底
const i18n = createI18n({
  legacy: false,
  locale: 'zh-CN',
  fallbackLocale: 'en-US',
  messages: {
    'zh-CN': zhCN,
    'en-US': enUS,
  },
});

export default i18n;
`;
}

// React 国际化入口：初始化后由入口文件 import 触发
export function i18nReact() {
  return `import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import zhCN from './zh-CN';
import enUS from './en-US';

i18n.use(initReactI18next).init({
  resources: {
    'zh-CN': { translation: zhCN },
    'en-US': { translation: enUS },
  },
  lng: 'zh-CN',
  fallbackLng: 'en-US',
  interpolation: { escapeValue: false },
});

export default i18n;
`;
}

// ===== 图表容器 =====
export function baseChartVue(ctx) {
  if (ctx.isTS) {
    return `<script setup lang="ts">
  import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import * as echarts from 'echarts';
  import type { EChartsOption } from 'echarts';

  // 图表配置由调用方传入，容器只负责初始化和自适应
  const props = defineProps<{ option: EChartsOption }>();

  const el = ref<HTMLDivElement | null>(null);
  let chart: echarts.ECharts | null = null;
  let observer: ResizeObserver | null = null;

  onMounted(() => {
    if (!el.value) return;
    chart = echarts.init(el.value);
    chart.setOption(props.option);
    // 容器尺寸变化时重绘，避免侧边栏收起后图表被拉伸
    observer = new ResizeObserver(() => chart?.resize());
    observer.observe(el.value);
  });

  watch(
    () => props.option,
    (option) => chart?.setOption(option),
    { deep: true },
  );

  onBeforeUnmount(() => {
    observer?.disconnect();
    chart?.dispose();
    chart = null;
  });
</script>

<template>
  <div ref="el" class="base-chart"></div>
</template>

<style scoped>
.base-chart {
  width: 100%;
  height: 320px;
}
</style>
`;
  }
  return `<script setup>
  import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import * as echarts from 'echarts';

  // 图表配置由调用方传入，容器只负责初始化和自适应
  const props = defineProps({ option: { type: Object, required: true } });

  const el = ref(null);
  let chart = null;
  let observer = null;

  onMounted(() => {
    if (!el.value) return;
    chart = echarts.init(el.value);
    chart.setOption(props.option);
    observer = new ResizeObserver(() => chart?.resize());
    observer.observe(el.value);
  });

  watch(() => props.option, (option) => chart?.setOption(option), { deep: true });

  onBeforeUnmount(() => {
    observer?.disconnect();
    chart?.dispose();
    chart = null;
  });
</script>

<template>
  <div ref="el" class="base-chart"></div>
</template>

<style scoped>
.base-chart {
  width: 100%;
  height: 320px;
}
</style>
`;
}

export function baseChartReact(ctx) {
  if (ctx.isTS) {
    return `import { useEffect, useRef } from 'react';
import * as echarts from 'echarts';
import type { EChartsOption } from 'echarts';
import './BaseChart.css';

interface BaseChartProps {
  option: EChartsOption;
}

// 图表配置由调用方传入，容器只负责初始化和自适应
export default function BaseChart({ option }: BaseChartProps) {
  const container = useRef<HTMLDivElement | null>(null);
  const chart = useRef<echarts.ECharts | null>(null);

  useEffect(() => {
    if (!container.current) return undefined;
    chart.current = echarts.init(container.current);
    chart.current.setOption(option);

    // 容器尺寸变化时重绘
    const observer = new ResizeObserver(() => chart.current?.resize());
    observer.observe(container.current);

    return () => {
      observer.disconnect();
      chart.current?.dispose();
      chart.current = null;
    };
  }, []);

  useEffect(() => {
    chart.current?.setOption(option);
  }, [option]);

  return <div ref={container} className="base-chart" />;
}
`;
  }
  return `import { useEffect, useRef } from 'react';
import * as echarts from 'echarts';
import './BaseChart.css';

// 图表配置由调用方传入，容器只负责初始化和自适应
export default function BaseChart({ option }) {
  const container = useRef(null);
  const chart = useRef(null);

  useEffect(() => {
    if (!container.current) return undefined;
    chart.current = echarts.init(container.current);
    chart.current.setOption(option);

    const observer = new ResizeObserver(() => chart.current?.resize());
    observer.observe(container.current);

    return () => {
      observer.disconnect();
      chart.current?.dispose();
      chart.current = null;
    };
  }, []);

  useEffect(() => {
    chart.current?.setOption(option);
  }, [option]);

  return <div ref={container} className="base-chart" />;
}
`;
}

export function baseChartCss() {
  return `.base-chart {
  width: 100%;
  height: 320px;
}
`;
}
