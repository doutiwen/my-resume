<template>
  <nav class="anchors" aria-label="章节导航">
    <ul class="anchors__list">
      <li v-for="section in sections" :key="section.id">
        <a
          class="anchors__item"
          :class="{ 'is-active': activeId === section.id }"
          :href="`#${section.id}`"
          @click.prevent="jump(section.id)"
        >
          <span class="anchors__num">{{ section.num }}</span>
          <span class="anchors__label">{{ section.label }}</span>
        </a>
      </li>
    </ul>
    <span class="anchors__bar" :style="{ transform: `scaleX(${progress})` }"></span>
  </nav>
</template>

<script setup>
  import { onBeforeUnmount, onMounted, ref } from 'vue';
  import { prefersReducedMotion } from '../composables/useReducedMotion';

  const props = defineProps({
    sections: { type: Array, default: () => [] },
  });

  const activeId = ref(props.sections[0]?.id ?? '');
  const progress = ref(0);

  let observer = null;
  let rafId = 0;

  // 用视口中段判定当前章节，避免首尾两节长期抢焦点
  const observeSections = () => {
    observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) activeId.value = entry.target.id;
        });
      },
      { rootMargin: '-45% 0px -50% 0px', threshold: 0 },
    );

    props.sections.forEach((section) => {
      const el = document.getElementById(section.id);
      if (el) observer.observe(el);
    });
  };

  const updateProgress = () => {
    const scrollable = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    progress.value = Math.min(1, Math.max(0, window.scrollY / scrollable));
  };

  const onScroll = () => {
    if (rafId) return;
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      updateProgress();
    });
  };

  const jump = (id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.scrollIntoView({
      behavior: prefersReducedMotion() ? 'auto' : 'smooth',
      block: 'start',
    });
  };

  onMounted(() => {
    observeSections();
    window.addEventListener('scroll', onScroll, { passive: true });
    updateProgress();
  });

  onBeforeUnmount(() => {
    if (observer) observer.disconnect();
    if (rafId) cancelAnimationFrame(rafId);
    window.removeEventListener('scroll', onScroll);
  });
</script>

<style scoped lang="scss">
  .anchors {
    position: sticky;
    top: 0;
    z-index: 20;
    background: rgba(11, 11, 13, 0.78);
    backdrop-filter: blur(12px);
    border-bottom: 1px solid var(--rp-line);
  }

  .anchors__list {
    display: flex;
    gap: var(--rp-5);
    max-width: var(--rp-content);
    margin: 0 auto;
    padding: var(--rp-3) var(--rp-5);
    overflow-x: auto;
    scrollbar-width: none;

    &::-webkit-scrollbar {
      display: none;
    }

    li {
      flex: none;
    }
  }

  .anchors__item {
    display: inline-flex;
    align-items: baseline;
    gap: var(--rp-2);
    padding: var(--rp-1) 0;
    color: var(--rp-text-3);
    font-size: var(--rp-fs-meta);
    transition: color var(--rp-dur-1) var(--rp-ease);

    &:hover {
      color: var(--rp-text-2);
    }

    &.is-active {
      color: var(--rp-text);
    }

    &.is-active .anchors__num {
      color: var(--rp-accent);
    }
  }

  .anchors__num {
    font-family: var(--rp-font-mono);
    font-size: var(--rp-fs-tag);
    letter-spacing: 0.06em;
    transition: color var(--rp-dur-1) var(--rp-ease);
  }

  // 阅读进度：贴在导航底边上的一条细线
  .anchors__bar {
    position: absolute;
    left: 0;
    bottom: -1px;
    width: 100%;
    height: 1px;
    background: var(--rp-accent);
    transform-origin: left center;
    transform: scaleX(0);
  }
</style>
