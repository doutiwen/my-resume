<template>
  <div class="ts" role="group" aria-label="明暗主题切换">
    <button
      v-for="item in options"
      :key="item.key"
      class="ts__btn"
      :class="{ 'is-active': theme === item.key }"
      :aria-pressed="theme === item.key"
      @click="setTheme(item.key)"
    >
      <i :class="`is-${item.key}`"></i>{{ item.label }}
    </button>
  </div>
</template>

<script setup>
  import { useTheme } from '../theme/useTheme';

  // 主题只有两个值，用分段控件比开关更直观，也能直接看到当前状态
  const { theme, setTheme } = useTheme();

  const options = [
    { key: 'dark', label: '暗色' },
    { key: 'light', label: '亮色' },
  ];
</script>

<style scoped lang="scss">
  .ts {
    display: flex;
    padding: 2px;
    gap: 2px;
    border: 1px solid var(--ds-line-2);
    border-radius: var(--ds-r-md);
    background: var(--ds-surface-2);
  }

  .ts__btn {
    display: flex;
    align-items: center;
    gap: 5px;
    height: 22px;
    padding: 0 8px;
    font-size: 11px;
    font-family: inherit;
    color: var(--ds-text-3);
    background: transparent;
    border: 0;
    border-radius: var(--ds-r-sm);
    cursor: pointer;

    &:hover {
      color: var(--ds-text-1);
    }

    &.is-active {
      color: var(--ds-text-1);
      background: var(--ds-surface-1);
      box-shadow: 0 0 0 1px var(--ds-line-2);
    }
  }

  // 小色块直接示意主题底色，不依赖文字理解
  .ts__btn i {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    border: 1px solid var(--ds-line-3);

    &.is-dark {
      background: #080c12;
    }

    &.is-light {
      background: #eef2f6;
    }
  }
</style>
