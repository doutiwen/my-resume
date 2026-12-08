<template>
  <header ref="rootRef" class="hero" :class="{ 'is-settled': settled }">
    <!-- 首屏 3D：只做一次镜头推进，结束后停止渲染，作为背景残留 -->
    <div ref="stageRef" class="hero__stage" aria-hidden="true"></div>

    <div class="hero__inner">
      <div class="hero__top">
        <RouterLink class="hero__back" to="/home">← 返回站点</RouterLink>
        <span class="hero__stamp">{{ resume.meta.updatedAt }} 更新</span>
      </div>

      <p class="hero__eyebrow">{{ resume.basic.title }}</p>
      <h1 class="hero__name">{{ resume.basic.name }}</h1>
      <p class="hero__tagline">{{ resume.basic.tagline }}</p>

      <ul class="hero__metrics">
        <li v-for="metric in resume.summary" :key="metric.label" class="hero__metric">
          <span class="hero__metric-value">
            <CountUp :value="metric.value" :decimals="metric.decimals ?? 0" />
            <i>{{ metric.unit }}</i>
          </span>
          <span class="hero__metric-label">{{ metric.label }}</span>
        </li>
      </ul>

      <div class="hero__contact">
        <a :href="`mailto:${resume.basic.email}`">{{ resume.basic.email }}</a>
        <span>{{ resume.basic.phone }}</span>
        <span>{{ resume.basic.location }}</span>
        <a
          v-for="link in resume.basic.links"
          :key="link.label"
          :href="link.url"
          target="_blank"
          rel="noreferrer"
        >
          {{ link.label }}
        </a>
      </div>

      <div class="hero__actions">
        <button class="hero__btn" type="button" @click="exportPdf">导出 PDF</button>
        <RouterLink class="hero__btn hero__btn--ghost" to="/resume/print">打印预览</RouterLink>
      </div>
    </div>

    <div class="hero__scroll" aria-hidden="true">
      <span class="hero__scroll-line"></span>
      向下滚动，沿时间轴进入
    </div>
  </header>
</template>

<script setup>
  import { onBeforeUnmount, onMounted, ref } from 'vue';
  import CountUp from './CountUp.vue';
  import { Timeline3D } from '../three/Timeline3D';
  import { resume, timelineSpan } from '../data/resume';
  import { prefersReducedMotion } from '../composables/useReducedMotion';

  const rootRef = ref(null);
  const stageRef = ref(null);
  const settled = ref(false);

  let scene = null;
  let introRaf = 0;

  // 3D 只认 CSS 变量，不维护第二份色板
  const readPalette = () => {
    const styles = getComputedStyle(rootRef.value);
    const pick = (name) => styles.getPropertyValue(name).trim();
    return {
      bg: pick('--rp-bg'),
      line: pick('--rp-line-solid'),
      text3: pick('--rp-text-3'),
      accent: pick('--rp-accent'),
    };
  };

  // 入场镜头：1.8s 内推进到 55% 进度，结束后不再占用帧
  const playIntro = () => {
    const begin = performance.now();
    const duration = 1800;
    const step = (now) => {
      const progress = Math.min(1, (now - begin) / duration);
      const eased = 1 - (1 - progress) ** 2;
      scene?.setProgress(eased * 0.55);
      if (progress < 1) {
        introRaf = requestAnimationFrame(step);
      } else {
        settled.value = true;
      }
    };
    introRaf = requestAnimationFrame(step);
  };

  const exportPdf = async () => {
    // 等字体就绪再打印，否则首行会用回退字体排版，分页位置会算偏
    if (document.fonts?.ready) await document.fonts.ready;
    window.print();
  };

  onMounted(() => {
    // 移动端与「减少动效」都不启动首屏 3D，直接看文字
    if (!stageRef.value || prefersReducedMotion() || window.innerWidth < 900) return;
    try {
      scene = new Timeline3D(stageRef.value, {
        timeline: resume.timeline,
        span: timelineSpan,
        palette: readPalette(),
      });
    } catch (error) {
      // WebGL 不可用时静默退出，首屏文字本身已经完整
      scene = null;
      return;
    }
    playIntro();
  });

  onBeforeUnmount(() => {
    if (introRaf) cancelAnimationFrame(introRaf);
    if (scene) scene.dispose();
    scene = null;
  });
</script>

<style scoped lang="scss">
  .hero {
    position: relative;
    min-height: 100vh;
    display: flex;
    align-items: center;
    overflow: hidden;
    padding: clamp(4.5rem, 9vh, 6.5rem) 0 var(--rp-7);
  }

  .hero__stage {
    position: absolute;
    inset: 0 0 0 auto;
    width: 62%;
    opacity: 0.6;
    pointer-events: none;
    // 左侧渐隐，保证大字压在画面上仍然清晰
    mask-image: linear-gradient(90deg, transparent 0%, #000 32%);
    transition: opacity 1.2s var(--rp-ease);
  }

  .hero.is-settled .hero__stage {
    opacity: 0.3;
  }

  .hero__inner {
    position: relative;
    z-index: 1;
    width: min(var(--rp-content), calc(100% - var(--rp-5) * 2));
    margin: 0 auto;
  }

  .hero__top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding-bottom: var(--rp-6);
    border-bottom: 1px solid var(--rp-line);
  }

  .hero__back {
    font-size: var(--rp-fs-meta);
    color: var(--rp-text-2);
    transition: color var(--rp-dur-1) var(--rp-ease);

    &:hover {
      color: var(--rp-accent);
    }
  }

  .hero__stamp {
    font-family: var(--rp-font-mono);
    font-size: var(--rp-fs-tag);
    color: var(--rp-text-3);
    letter-spacing: 0.08em;
  }

  .hero__eyebrow {
    margin-top: var(--rp-6);
    font-family: var(--rp-font-mono);
    font-size: var(--rp-fs-meta);
    color: var(--rp-accent);
    letter-spacing: 0.2em;
  }

  .hero__name {
    margin-top: var(--rp-3);
    font-size: var(--rp-fs-name);
    line-height: var(--rp-lh-tight);
    font-weight: 700;
    letter-spacing: -0.035em;
  }

  .hero__tagline {
    max-width: 32em;
    margin-top: var(--rp-4);
    font-size: clamp(1rem, 1.5vw, 1.25rem);
    color: var(--rp-text-2);
  }

  .hero__metrics {
    display: flex;
    flex-wrap: wrap;
    gap: var(--rp-6);
    margin-top: var(--rp-6);
    padding-top: var(--rp-4);
    border-top: 1px solid var(--rp-line);
  }

  .hero__metric {
    display: flex;
    flex-direction: column;
    gap: var(--rp-1);
  }

  .hero__metric-value {
    display: flex;
    align-items: baseline;
    gap: var(--rp-1);
    font-family: var(--rp-font-mono);
    font-size: clamp(1.75rem, 2.6vw, 2.5rem);
    font-weight: 600;
    line-height: 1;

    i {
      font-style: normal;
      font-size: var(--rp-fs-meta);
      color: var(--rp-accent);
    }
  }

  .hero__metric-label {
    font-size: var(--rp-fs-meta);
    color: var(--rp-text-3);
  }

  .hero__contact {
    display: flex;
    flex-wrap: wrap;
    gap: var(--rp-2) var(--rp-5);
    margin-top: var(--rp-5);
    font-size: var(--rp-fs-meta);
    color: var(--rp-text-2);

    a {
      border-bottom: 1px solid var(--rp-line-2);
      transition: border-color var(--rp-dur-1) var(--rp-ease);

      &:hover {
        border-color: var(--rp-accent);
        color: var(--rp-text);
      }
    }
  }

  .hero__actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--rp-3);
    margin-top: var(--rp-5);
  }

  .hero__btn {
    padding: var(--rp-2) var(--rp-5);
    border: 1px solid var(--rp-accent);
    background: var(--rp-accent);
    color: #fff;
    font-size: var(--rp-fs-meta);
    letter-spacing: 0.02em;
    transition:
      background var(--rp-dur-1) var(--rp-ease),
      color var(--rp-dur-1) var(--rp-ease);

    &:hover {
      background: transparent;
      color: var(--rp-accent);
    }

    &--ghost {
      background: transparent;
      border-color: var(--rp-line-2);
      color: var(--rp-text-2);

      &:hover {
        border-color: var(--rp-accent);
        color: var(--rp-accent);
      }
    }
  }

  .hero__scroll {
    position: absolute;
    left: 50%;
    bottom: var(--rp-5);
    transform: translateX(-50%);
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: var(--rp-2);
    font-family: var(--rp-font-mono);
    font-size: var(--rp-fs-tag);
    letter-spacing: 0.12em;
    color: var(--rp-text-3);
  }

  .hero__scroll-line {
    width: 1px;
    height: 42px;
    background: linear-gradient(to bottom, var(--rp-line-2), transparent);
  }

  @media (max-width: 900px) {
    .hero__stage {
      display: none;
    }

    .hero__metrics {
      gap: var(--rp-5);
    }

    .hero__scroll {
      display: none;
    }
  }
</style>
