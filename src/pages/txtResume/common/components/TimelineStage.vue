<template>
  <section id="timeline" ref="sectionRef" class="tl">
    <SectionHeading
      v-reveal
      num="01"
      title="工作经历"
      en="EXPERIENCE"
      desc="左侧是一条伸向时间深处的轨道：每段经历是一座跨轨站牌，滚动到哪一段，镜头就停在哪一座上。"
    />

    <div class="tl__grid">
      <div class="tl__stage-col">
        <div ref="stageRef" class="tl__stage">
          <div class="tl__canvas" aria-hidden="true"></div>

          <!-- 渐晕与颗粒用 CSS 叠，省一次全屏后期 pass -->
          <div v-if="webglOk" class="tl__grade" aria-hidden="true"></div>

          <!-- 当前时间读数：与左侧站牌同步 -->
          <div v-if="webglOk" class="tl__hud" aria-hidden="true">
            <span class="tl__hud-kicker">TIME AXIS</span>
            <strong class="tl__hud-year">{{ activeYear }}</strong>
            <span class="tl__hud-step">{{ activeIndex }} / {{ workItems.length }} 段</span>
          </div>

          <!-- 年份与站牌标签的坐标由 3D 相机投影得到，文字仍走 HTML -->
          <div class="tl__labels" aria-hidden="true">
            <template v-for="label in labels" :key="label.key">
              <span v-if="label.kind === 'year'" class="tl__label-year" :class="{ 'is-active': label.active }" :style="labelStyle(label)">
                {{ label.text }}
              </span>
              <span v-else-if="label.kind === 'now'" class="tl__label-now" :style="labelStyle(label)">
                <b>{{ label.text }}</b><i>{{ label.sub }}</i>
              </span>
              <span
                v-else
                class="tl__label-node"
                :class="[label.side >= 0 ? 'is-right' : 'is-left', { 'is-active': label.active }]"
                :style="labelStyle(label)"
              >
                <span class="tl__label-head"><em>{{ label.order }}</em>{{ label.text }}</span>
                <strong class="tl__label-title">{{ label.sub }}</strong>
                <span class="tl__label-meta">{{ label.duration }}</span>
              </span>
            </template>
          </div>

          <!-- WebGL 不可用 / 窄屏时的 2D 轴线，信息不丢 -->
          <div v-if="!webglOk" class="tl__fallback" aria-hidden="true">
            <span v-for="year in fallbackYears" :key="year" class="tl__fallback-year">
              {{ year }}
            </span>
          </div>

          <p class="tl__hint">
            {{ webglOk ? '轨道向前为时间 · 站牌标注在岗时长' : '2D 时间轴 · 按年份标注' }}
          </p>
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
  import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
  import SectionHeading from './SectionHeading.vue';
  import { reveal } from '../directives/reveal';
  import { Timeline3D } from '../three/Timeline3D';
  import { timelineSpan, workTimeline, formatPeriod } from '../data/resume';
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

  // HUD 读数跟着「当前条目」走，而不是原始滚动进度，避免镜头与数字对不上
  const activeItem = computed(() => workTimeline.find((item) => item.id === activeId.value));
  const activeIndex = computed(
    () => workItems.findIndex((item) => item.id === activeId.value) + 1,
  );
  const activeYear = computed(
    () => activeItem.value?.start.split('.')[0] ?? String(Math.floor(timelineSpan.from)),
  );

  // 2D 降级时的年份刻度，与 3D 场景取同一段区间；
  // 跨度长时隔年标注，避免十几个年份挤在一条短轴上互相压字
  const fallbackYears = [];
  const fallbackStep = timelineSpan.to - timelineSpan.from > 8 ? 2 : 1;
  for (
    let year = Math.floor(timelineSpan.from);
    year <= Math.floor(timelineSpan.to);
    year += fallbackStep
  ) {
    fallbackYears.push(year);
  }

  let scene = null;
  let activeObserver = null;

  const readPalette = () => {
    const styles = getComputedStyle(sectionRef.value);
    const pick = (name) => styles.getPropertyValue(name).trim();
    return {
      bg: pick('--rp-bg'),
      text3: pick('--rp-text-3'),
      accent: pick('--rp-accent'),
    };
  };

  // 标签样式：位置来自投影，锚点与缩放按「年份 / 右侧站牌 / 左侧站牌」分别对齐
  const labelStyle = (label) => {
    const style = {
      left: `${label.x}px`,
      top: `${label.y}px`,
      opacity: label.opacity,
    };
    if (label.kind === 'year') {
      // 刻度文字从锚点向右展开，排在刻度外端
      style.transform = `translate(0, -50%) scale(${label.scale})`;
      style.transformOrigin = '0% 50%';
    } else if (label.kind === 'now') {
      // 终点标记排在虚线顶端右侧
      style.transform = `translate(0, -50%) scale(${label.scale})`;
      style.transformOrigin = '0% 50%';
    } else if (label.side >= 0) {
      // 右侧站牌：底边贴住横梁端点，向上展开
      style.transform = `translate(0, -100%) scale(${label.scale})`;
      style.transformOrigin = '0% 100%';
    } else {
      // 左侧站牌：底边贴住横梁端点，向左展开
      style.transform = `translate(-100%, -100%) scale(${label.scale})`;
      style.transformOrigin = '100% 100%';
    }
    return style;
  };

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

    // 窄屏（单列布局）与减少动效环境直接走 2D 轴线，避免为装饰性 3D 付性能代价
    if (prefersReducedMotion() || window.innerWidth <= 960) {
      webglOk.value = false;
      return;
    }

    await nextTick();
    try {
      scene = new Timeline3D(stageRef.value, {
        // 这一节只讲工作经历，场景里也只放工作条目，避免无关柱体干扰阅读
        timeline: workTimeline,
        span: timelineSpan,
        palette: readPalette(),
        onLabels: (list) => {
          labels.value = list;
        },
      });
      // 首帧直接落到当前条目，不播一段入场飞行
      scene.setActive(activeId.value, true);
    } catch (error) {
      // 创建上下文失败（禁用 WebGL / 显卡黑名单）时整体退回 2D
      console.warn('[TimelineStage] 3D 场景创建失败，回退 2D 轴线', error);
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

  .tl__stage-col {
    // 撑满栅格行高，sticky 才有可停留的区间（align-items: start 会让它只和内容等高）
    align-self: stretch;
  }

  .tl__stage {
    position: sticky;
    top: 92px;
    height: calc(100vh - 150px);
    // 舞台比条目列矮一截，sticky 才能覆盖更长的阅读区间
    max-height: 620px;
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
  }

  // 渐晕 + 颗粒：把视线收回画面中央，压掉三维渲染的塑料感
  .tl__grade {
    position: absolute;
    inset: 0;
    pointer-events: none;
    background: radial-gradient(115% 85% at 52% 44%, transparent 50%, rgba(6, 6, 8, 0.52) 100%);

    &::after {
      content: '';
      position: absolute;
      inset: -15%;
      opacity: 0.055;
      background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='140' height='140'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='2'/></filter><rect width='140' height='140' filter='url(%23n)'/></svg>");
      background-size: 140px 140px;
    }
  }

  // 年份刻度：尺身外侧的小号刻度文字，当前年份换成朱砂
  .tl__label-year {
    position: absolute;
    font-family: var(--rp-font-mono);
    font-size: 9px;
    letter-spacing: 0.1em;
    white-space: nowrap;
    color: var(--rp-text-3);
    font-variant-numeric: tabular-nums;

    &.is-active {
      color: var(--rp-accent);
    }
  }

  // 终点标记：NOW + 数据更新时间
  .tl__label-now {
    position: absolute;
    display: flex;
    align-items: baseline;
    gap: 6px;
    font-family: var(--rp-font-mono);
    font-size: 9.5px;
    white-space: nowrap;
    color: var(--rp-accent);
    font-variant-numeric: tabular-nums;

    b {
      font-weight: 500;
      letter-spacing: 0.18em;
    }

    i {
      font-style: normal;
      letter-spacing: 0.06em;
      color: var(--rp-text-3);
    }
  }

  // 站台牌：编号 + 时间段 / 职位 / 在岗时长
  // 尺寸必须与 Timeline3D.js 的 PLATE_WIDTH / PLATE_HEIGHT 一致，
  // 3D 背板就是按这两个值反推世界尺寸的，改了这里也要改那边。
  .tl__label-node {
    position: absolute;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 1px;
    width: 176px;
    height: 64px;
    padding: 0 9px;
    box-sizing: border-box;
    white-space: nowrap;
    background: rgba(11, 11, 13, 0.62);
    border-left: 2px solid var(--rp-line-2);
    pointer-events: none;

    // 左侧站牌贴右边框，文字右对齐
    &.is-left {
      align-items: flex-end;
      text-align: right;
    }

    &.is-active {
      border-left-color: var(--rp-accent);
    }
  }

  .tl__label-head {
    display: flex;
    align-items: baseline;
    gap: 7px;
    font-family: var(--rp-font-mono);
    font-size: 9.5px;
    letter-spacing: 0.05em;
    color: var(--rp-text-3);
    font-variant-numeric: tabular-nums;

    em {
      font-style: normal;
      letter-spacing: 0.1em;
      color: var(--rp-text-3);
    }
  }

  .tl__label-title {
    font-size: 13px;
    font-weight: 600;
    line-height: 1.45;
    color: var(--rp-text-2);
  }

  .tl__label-meta {
    font-family: var(--rp-font-mono);
    font-size: 9px;
    letter-spacing: 0.04em;
    color: var(--rp-text-3);
    font-variant-numeric: tabular-nums;
  }

  .tl__label-node.is-active {
    .tl__label-head,
    .tl__label-head em {
      color: var(--rp-accent);
    }

    .tl__label-title {
      color: var(--rp-text);
    }

    .tl__label-meta {
      color: var(--rp-text-2);
    }
  }

  // 当前时间读数：让「镜头停在哪一年」有数字可对
  .tl__hud {
    position: absolute;
    left: var(--rp-4);
    top: var(--rp-4);
    display: flex;
    flex-direction: column;
    gap: 2px;
    pointer-events: none;
  }

  .tl__hud-kicker {
    font-family: var(--rp-font-mono);
    font-size: 9px;
    letter-spacing: 0.2em;
    color: var(--rp-text-3);
  }

  .tl__hud-year {
    font-family: var(--rp-font-mono);
    font-size: 22px;
    font-weight: 600;
    line-height: 1;
    letter-spacing: 0.02em;
  }

  .tl__hud-step {
    font-family: var(--rp-font-mono);
    font-size: 10px;
    letter-spacing: 0.08em;
    color: var(--rp-text-3);
  }

  .tl__fallback {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    // 底部留出图例的位置，年份不会和图例压在一起
    padding: var(--rp-6) var(--rp-5) var(--rp-7) var(--rp-7);
    overflow: hidden;

    // 2D 轴线：3D 不可用时仍然看得见“时间在往后走”
    &::before {
      content: '';
      position: absolute;
      left: var(--rp-6);
      top: var(--rp-6);
      bottom: var(--rp-7);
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
    left: var(--rp-4);
    bottom: var(--rp-3);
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

  @media (min-width: 961px) {
    // 每段经历占约半屏：站牌切换才有足够的滚动距离，不会被一屏掠过
    .tl__entry {
      min-height: 46vh;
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
