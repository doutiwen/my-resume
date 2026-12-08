<template>
  <section id="timeline" ref="sectionRef" class="tl">
    <SectionHeading
      v-reveal
      num="01"
      title="工作经历"
      en="EXPERIENCE"
      desc="左侧轴线沿时间向里生长，滚动时相机随之推进；右侧是同一段时间的文字记录。"
    />

    <div class="tl__grid">
      <div class="tl__stage-col">
        <div ref="stageRef" class="tl__stage">
          <div class="tl__canvas" aria-hidden="true"></div>

          <!-- 年份标签由 3D 场景投影得到，文字仍用 HTML 渲染 -->
          <div class="tl__labels" aria-hidden="true">
            <span
              v-for="label in labels"
              :key="label.key"
              :style="{ left: `${label.x}px`, top: `${label.y}px` }"
            >
              {{ label.text }}
            </span>
          </div>

          <!-- WebGL 不可用 / 窄屏时的 2D 轴线，信息不丢 -->
          <div v-if="!webglOk" class="tl__fallback" aria-hidden="true">
            <span v-for="year in fallbackYears" :key="year" class="tl__fallback-year">
              {{ year }}
            </span>
          </div>

          <p class="tl__hint">Z 轴 = 时间 · 向上为工作，向下为项目</p>
        </div>
      </div>

      <ol ref="entriesRef" class="tl__entries">
        <li
          v-for="item in workItems"
          :key="item.id"
          class="tl__entry"
          :class="{ 'is-active': activeId === item.id }"
          :data-id="item.id"
        >
          <div class="tl__entry-meta">
            <span class="tl__period">{{ formatPeriod(item) }}</span>
            <span class="tl__org">{{ item.org }}</span>
          </div>
          <h3 class="tl__entry-title">{{ item.title }}</h3>
          <p class="tl__entry-role">{{ item.role }}</p>
          <ul class="tl__bullets">
            <li v-for="(bullet, index) in item.bullets" :key="index">{{ bullet.text }}</li>
          </ul>
          <ul class="tl__stack">
            <li v-for="tech in item.stack" :key="tech">{{ tech }}</li>
          </ul>
        </li>
      </ol>
    </div>
  </section>
</template>

<script setup>
  import { nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
  import SectionHeading from './SectionHeading.vue';
  import { reveal } from '../directives/reveal';
  import { Timeline3D } from '../three/Timeline3D';
  import {
    resume,
    timelineSpan,
    workTimeline,
    formatPeriod,
  } from '../data/resume';
  import { useScrollProgress } from '../composables/useScrollProgress';
  import { prefersReducedMotion } from '../composables/useReducedMotion';

  const sectionRef = ref(null);
  const stageRef = ref(null);
  const entriesRef = ref(null);

  const vReveal = reveal;

  const labels = ref([]);
  const activeId = ref(workTimeline[workTimeline.length - 1]?.id ?? '');
  const webglOk = ref(true);

  // 列表按时间倒序展示，最新的经历在最上面
  const workItems = [...workTimeline].reverse();

  // 2D 降级时的年份刻度，与 3D 场景取同一段区间
  const fallbackYears = [];
  for (let year = Math.floor(timelineSpan.from); year <= Math.floor(timelineSpan.to); year += 1) {
    fallbackYears.push(year);
  }

  let scene = null;
  let activeObserver = null;

  const readPalette = () => {
    const styles = getComputedStyle(sectionRef.value);
    const pick = (name) => styles.getPropertyValue(name).trim();
    return {
      bg: pick('--rp-bg'),
      line: pick('--rp-line-solid'),
      text3: pick('--rp-text-3'),
      accent: pick('--rp-accent'),
    };
  };

  // 滚动进度驱动相机推进；节流在 composable 里完成
  useScrollProgress(sectionRef, (progress) => {
    scene?.setProgress(progress);
  });

  const observeEntries = () => {
    const list = entriesRef.value;
    if (!list) return;
    activeObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const id = entry.target.dataset.id;
          activeId.value = id;
          scene?.setActive(id);
        });
      },
      { rootMargin: '-42% 0px -48% 0px', threshold: 0 },
    );
    Array.from(list.children).forEach((el) => activeObserver.observe(el));
  };

  const onBeforePrint = () => scene?.pause();
  const onAfterPrint = () => scene?.resume();

  onMounted(async () => {
    observeEntries();
    window.addEventListener('beforeprint', onBeforePrint);
    window.addEventListener('afterprint', onAfterPrint);

    // 窄屏与减少动效环境直接走 2D 轴线，避免为装饰性 3D 付性能代价
    if (prefersReducedMotion() || window.innerWidth < 760) {
      webglOk.value = false;
      return;
    }

    await nextTick();
    try {
      scene = new Timeline3D(stageRef.value, {
        timeline: resume.timeline,
        span: timelineSpan,
        palette: readPalette(),
        onLabels: (list) => {
          labels.value = list;
        },
      });
      scene.setActive(activeId.value);
    } catch (error) {
      // 创建上下文失败（禁用 WebGL / 显卡黑名单）时整体退回 2D
      webglOk.value = false;
    }
  });

  onBeforeUnmount(() => {
    window.removeEventListener('beforeprint', onBeforePrint);
    window.removeEventListener('afterprint', onAfterPrint);
    if (activeObserver) activeObserver.disconnect();
    if (scene) scene.dispose();
    scene = null;
  });
</script>

<style scoped lang="scss">
  .tl {
    max-width: var(--rp-content);
    margin: 0 auto;
    padding: var(--rp-9) var(--rp-5) 0;
  }

  .tl__grid {
    display: grid;
    grid-template-columns: minmax(0, 0.92fr) minmax(0, 1.08fr);
    gap: var(--rp-7);
    align-items: start;
  }

  .tl__stage {
    position: sticky;
    top: 92px;
    height: calc(100vh - 150px);
    min-height: 380px;
    border: 1px solid var(--rp-line);
    background:
      radial-gradient(120% 90% at 70% 20%, rgba(228, 87, 61, 0.06), transparent 60%),
      var(--rp-bg-soft);
    overflow: hidden;
  }

  .tl__canvas {
    position: absolute;
    inset: 0;

    :deep(canvas) {
      display: block;
      width: 100%;
      height: 100%;
    }
  }

  .tl__labels {
    position: absolute;
    inset: 0;
    pointer-events: none;

    span {
      position: absolute;
      transform: translate(-50%, -50%);
      padding: 1px 4px;
      font-family: var(--rp-font-mono);
      font-size: 10px;
      letter-spacing: 0.1em;
      color: var(--rp-text-3);
      background: rgba(11, 11, 13, 0.55);
    }
  }

  .tl__fallback {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    padding: var(--rp-6) var(--rp-5) var(--rp-6) var(--rp-7);
    overflow: hidden;

    // 2D 轴线：3D 不可用时仍然看得见“时间在往后走”
    &::before {
      content: '';
      position: absolute;
      left: var(--rp-6);
      top: var(--rp-6);
      bottom: var(--rp-6);
      width: 1px;
      background: var(--rp-line-solid);
    }
  }

  .tl__fallback-year {
    position: relative;
    padding-left: var(--rp-4);
    font-family: var(--rp-font-mono);
    font-size: var(--rp-fs-tag);
    color: var(--rp-text-3);

    &::before {
      content: '';
      position: absolute;
      left: calc(var(--rp-4) * -1);
      top: 50%;
      width: var(--rp-3);
      height: 1px;
      background: var(--rp-line-solid);
    }
  }

  .tl__hint {
    position: absolute;
    right: var(--rp-4);
    top: var(--rp-3);
    font-family: var(--rp-font-mono);
    font-size: 10px;
    letter-spacing: 0.08em;
    color: var(--rp-text-3);
  }

  .tl__entries {
    border-left: 1px solid var(--rp-line);
  }

  .tl__entry {
    position: relative;
    padding: 0 0 var(--rp-7) var(--rp-6);
    transition: opacity var(--rp-dur-2) var(--rp-ease);

    // 时间点：与左侧轴线呼应的小方块
    &::before {
      content: '';
      position: absolute;
      left: -4px;
      top: 6px;
      width: 7px;
      height: 7px;
      background: var(--rp-bg);
      border: 1px solid var(--rp-line-2);
      transition:
        background var(--rp-dur-2) var(--rp-ease),
        border-color var(--rp-dur-2) var(--rp-ease);
    }

    &.is-active::before {
      background: var(--rp-accent);
      border-color: var(--rp-accent);
    }

    &.is-active .tl__entry-title {
      color: var(--rp-text);
    }
  }

  .tl__entry-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: var(--rp-3);
    margin-bottom: var(--rp-2);
  }

  .tl__period {
    font-family: var(--rp-font-mono);
    font-size: var(--rp-fs-tag);
    letter-spacing: 0.04em;
    color: var(--rp-accent);
  }

  .tl__org {
    font-size: var(--rp-fs-meta);
    color: var(--rp-text-3);
  }

  .tl__entry-title {
    font-size: var(--rp-fs-title);
    font-weight: 600;
    color: var(--rp-text-2);
    transition: color var(--rp-dur-2) var(--rp-ease);
  }

  .tl__entry-role {
    margin-top: var(--rp-1);
    font-size: var(--rp-fs-meta);
    color: var(--rp-text-3);
  }

  .tl__bullets {
    margin-top: var(--rp-3);
    display: flex;
    flex-direction: column;
    gap: var(--rp-2);

    li {
      position: relative;
      padding-left: var(--rp-4);
      color: var(--rp-text-2);
      font-size: var(--rp-fs-body);

      &::before {
        content: '';
        position: absolute;
        left: 0;
        top: 0.72em;
        width: 8px;
        height: 1px;
        background: var(--rp-line-2);
      }
    }
  }

  .tl__stack {
    display: flex;
    flex-wrap: wrap;
    gap: var(--rp-2);
    margin-top: var(--rp-3);

    li {
      padding: 1px var(--rp-2);
      border: 1px solid var(--rp-line);
      font-family: var(--rp-font-mono);
      font-size: var(--rp-fs-tag);
      color: var(--rp-text-3);
    }
  }

  @media (max-width: 960px) {
    .tl {
      padding-top: var(--rp-8);
    }

    .tl__grid {
      grid-template-columns: 1fr;
      gap: var(--rp-6);
    }

    .tl__stage {
      position: relative;
      top: 0;
      height: 260px;
      min-height: 0;
    }
  }
</style>
