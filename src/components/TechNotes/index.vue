<template>
  <button
    v-if="visible"
    ref="tabRef"
    :class="['tech-tab', { 'tech-tab--gismap': normalizedPath === '/gismap' }]"
    type="button"
    :aria-label="`打开 ${label} 技术档案`"
    :title="`${label} · 技术档案`"
    @click="openPanel"
  >
    <span v-if="showDot" class="tech-tab__dot" aria-hidden="true"></span>
    <span class="tech-tab__label">{{ label }} · 技术档案</span>
  </button>

  <Drawer v-if="isOpen" :path="route.path" @close="closePanel" />
</template>

<script setup>
  import {
    computed,
    defineAsyncComponent,
    nextTick,
    onBeforeUnmount,
    onMounted,
    ref,
    watch,
  } from 'vue';
  import { useRoute } from 'vue-router';

  // 抽屉内容按需加载：不打开就不把技术档案数据带进首屏
  const Drawer = defineAsyncComponent(() => import('./Drawer.vue'));

  const TECH_TITLES = {
    '/home': '本站',
    '/lowcode': '低代码工作台',
    '/lowcodepreview': '低代码工作台',
    '/txtresume': '文字简历',
    '/3d': '3D 程序化城市',
    '/bigscreen': '数据中心大屏',
    '/gismap': '用地选址合规预检',
    '/tankgame': '坦克大战',
    '/scaffold': '脚手架配置台',
  };

  const HIDDEN_PATHS = new Set(['/resume/print', '/test']);
  const route = useRoute();
  const isOpen = ref(false);
  const showDot = ref(false);
  const tabRef = ref(null);

  const normalizedPath = computed(() => route.path.toLowerCase().replace(/\/+$/, '') || '/home');
  const visible = computed(() => !HIDDEN_PATHS.has(normalizedPath.value));
  const label = computed(() => TECH_TITLES[normalizedPath.value] ?? '技术档案');

  // 用 replaceState 同步 ?tech=1，不触发路由跳转，方便分享当前档案
  function syncQuery(open) {
    const url = new URL(window.location.href);
    if (open) url.searchParams.set('tech', '1');
    else url.searchParams.delete('tech');
    window.history.replaceState({}, '', url);
  }

  function openPanel() {
    isOpen.value = true;
    showDot.value = false;
    try {
      localStorage.setItem('tech-notes-seen', '1');
    } catch {
      // 隐私模式下写入失败不影响使用
    }
    syncQuery(true);
  }

  async function closePanel() {
    isOpen.value = false;
    syncQuery(false);
    await nextTick();
    tabRef.value?.focus();
  }

  // 支持页面内按钮通过自定义事件打开档案（窄屏隐藏右侧标签时的备用入口）
  function onExternalOpen() {
    if (visible.value) openPanel();
  }

  // 切路由时关闭抽屉，避免档案停留在新页面上
  watch(
    () => route.fullPath,
    () => {
      if (isOpen.value) closePanel();
    }
  );

  onMounted(() => {
    window.addEventListener('tech-notes:open', onExternalOpen);
    try {
      showDot.value = localStorage.getItem('tech-notes-seen') !== '1';
    } catch {
      showDot.value = false;
    }
    const params = new URLSearchParams(window.location.search);
    if (visible.value && params.get('tech') === '1') openPanel();
  });

  onBeforeUnmount(() => {
    window.removeEventListener('tech-notes:open', onExternalOpen);
  });
</script>

<style lang="scss" scoped>
  .tech-tab {
    position: fixed;
    top: 50%;
    right: 0;
    z-index: 2200;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    min-height: 150px;
    padding: 14px 8px;
    font-family: inherit;
    color: rgba(200, 220, 250, 0.78);
    background: rgba(10, 18, 32, 0.82);
    border: 1px solid rgba(110, 165, 235, 0.25);
    border-right: none;
    border-radius: 10px 0 0 10px;
    backdrop-filter: blur(10px);
    cursor: pointer;
    transform: translate(0, -50%);
    transition: transform 0.2s ease, border-color 0.2s ease, color 0.2s ease, background 0.2s ease;

    &:hover {
      color: #fff;
      background: rgba(16, 28, 48, 0.9);
      border-color: rgba(130, 190, 255, 0.6);
      transform: translate(-4px, -50%);
    }

    &:focus-visible {
      outline: 2px solid rgba(127, 192, 255, 0.8);
      outline-offset: 2px;
    }
  }

  .tech-tab__dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: #ff9a6a;
    box-shadow: 0 0 8px rgba(255, 154, 106, 0.8);
  }

  .tech-tab__label {
    font-size: 11px;
    line-height: 1.2;
    letter-spacing: 2px;
    writing-mode: vertical-rl;
  }

  @media (max-width: 720px) {
    .tech-tab {
      top: auto;
      right: 16px;
      bottom: 88px;
      flex-direction: row;
      min-height: 0;
      padding: 10px 14px;
      border: 1px solid rgba(110, 165, 235, 0.25);
      border-radius: 999px;
      transform: none;

      &:hover {
        transform: translateY(-2px);
      }
    }

    .tech-tab__label {
      font-size: 11px;
      letter-spacing: 1px;
      writing-mode: horizontal-tb;
    }

    /* GIS 地图页控件密集：窄屏隐藏浮动标签，由页面控制卡「说明」按钮打开档案 */
    .tech-tab--gismap {
      display: none;
    }
  }

  @media print {
    .tech-tab {
      display: none;
    }
  }
</style>
