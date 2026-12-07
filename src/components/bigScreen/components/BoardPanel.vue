<template>
  <section class="ds-panel" :class="{ 'is-flush': !padded }">
    <header class="ds-panel__head">
      <i class="ds-panel__mark"></i>
      <h2 class="ds-panel__title">{{ title }}</h2>
      <span v-if="sub" class="ds-panel__sub">{{ sub }}</span>
      <div class="ds-panel__extra">
        <slot name="extra" />
      </div>
    </header>
    <div class="ds-panel__body">
      <slot />
    </div>
  </section>
</template>

<script setup>
  // 面板外壳：统一标题栏、分割线与内边距，避免 7 个区块各写一套
  defineProps({
    title: { type: String, required: true },
    sub: { type: String, default: '' },
    padded: { type: Boolean, default: true },
  });
</script>

<style scoped lang="scss">
  .ds-panel {
    display: flex;
    flex-direction: column;
    min-height: 0;
    background: var(--ds-surface-1);
    border: 1px solid var(--ds-line-1);
    border-radius: var(--ds-r-lg);
    overflow: hidden;
    transition:
      background-color 0.18s ease,
      border-color 0.18s ease;
  }

  .ds-panel__head {
    flex: none;
    display: flex;
    align-items: center;
    gap: 8px;
    height: 34px;
    padding: 0 12px;
    border-bottom: 1px solid var(--ds-line-1);
  }

  // 用 2px 竖条代替装饰图标：信息密度优先，不做发光边框
  .ds-panel__mark {
    width: 2px;
    height: 12px;
    border-radius: 1px;
    background: var(--ds-brand);
  }

  .ds-panel__title {
    font-size: 13px;
    font-weight: 600;
    letter-spacing: 0.04em;
    color: var(--ds-text-1);
  }

  .ds-panel__sub {
    font-size: 9px;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--ds-text-4);
  }

  .ds-panel__extra {
    margin-left: auto;
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 11px;
    color: var(--ds-text-3);
  }

  .ds-panel__body {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    padding: 10px 12px 12px;
  }

  .ds-panel.is-flush .ds-panel__body {
    padding: 0;
  }
</style>
