<template>
  <header class="sec-head">
    <div class="sec-head__bar">
      <span class="sec-head__num">{{ num }}</span>
      <span v-if="en" class="sec-head__en">{{ en }}</span>
    </div>
    <h2 class="sec-head__title">{{ title }}</h2>
    <p v-if="desc" class="sec-head__desc">{{ desc }}</p>
  </header>
</template>

<script setup>
  defineProps({
    num: { type: String, required: true },
    title: { type: String, required: true },
    en: { type: String, default: '' },
    desc: { type: String, default: '' },
  });
</script>

<style scoped lang="scss">
  .sec-head {
    position: relative;
    padding-top: var(--rp-5);
    border-top: 1px solid var(--rp-line);
    margin-bottom: var(--rp-7);

    &__bar {
      display: flex;
      align-items: baseline;
      gap: var(--rp-3);
      margin-bottom: var(--rp-4);
    }

    &__num {
      font-family: var(--rp-font-mono);
      font-size: var(--rp-fs-meta);
      color: var(--rp-accent);
      letter-spacing: 0.08em;
    }

    &__en {
      font-family: var(--rp-font-mono);
      font-size: var(--rp-fs-tag);
      color: var(--rp-text-3);
      letter-spacing: 0.18em;
    }

    &__title {
      font-size: var(--rp-fs-chapter);
      line-height: var(--rp-lh-tight);
      font-weight: 600;
      letter-spacing: -0.01em;
    }

    &__desc {
      max-width: var(--rp-measure);
      margin-top: var(--rp-3);
      color: var(--rp-text-2);
      font-size: var(--rp-fs-meta);
    }

    // 标题的擦除式入场：由 v-reveal 加上 is-revealed 后播放一次
    &.is-revealed &__title {
      animation: title-wipe var(--rp-dur-2) var(--rp-ease) both;
    }
  }

  @keyframes title-wipe {
    from {
      clip-path: inset(0 100% 0 0);
    }
    to {
      clip-path: inset(0 0 0 0);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .sec-head.is-revealed .sec-head__title {
      animation: none;
    }
  }
</style>
