<template>
  <section id="projects" class="pj">
    <SectionHeading
      v-reveal
      num="02"
      title="项目"
      en="PROJECTS"
      desc="正面是当时的问题，翻到背面看取舍与结果。点击或回车翻转。"
    />

    <ul class="pj__deck">
      <li
        v-for="(item, index) in projectItems"
        :key="item.id"
        v-reveal
        class="pj__card"
        :class="{ 'is-flipped': isFlipped(item.id) }"
      >
        <div
          class="pj__flipper"
          role="button"
          tabindex="0"
          :aria-expanded="isFlipped(item.id)"
          :aria-label="`${item.title}：翻开查看结果`"
          @click="toggle(item.id)"
          @keydown.enter.prevent="toggle(item.id)"
          @keydown.space.prevent="toggle(item.id)"
        >
          <!-- 正面：问题与背景 -->
          <div class="pj__face pj__front">
            <div class="pj__head">
              <span class="pj__index">{{ String(index + 1).padStart(2, '0') }}</span>
              <span class="pj__period">{{ item.start }} — {{ item.end }}</span>
            </div>
            <h3 class="pj__title">{{ item.title }}</h3>
            <p class="pj__role">{{ item.org }} · {{ item.role }}</p>
            <p class="pj__problem">{{ item.problem }}</p>
            <span class="pj__cue">翻开看结果 →</span>
          </div>

          <!-- 背面：结果与关键取舍 -->
          <div class="pj__face pj__back">
            <div class="pj__head">
              <span class="pj__index">结果</span>
              <span class="pj__period">{{ item.role }}</span>
            </div>
            <ul class="pj__results">
              <li v-for="result in item.results" :key="result">{{ result }}</li>
            </ul>
            <p class="pj__sub">关键取舍</p>
            <ul class="pj__decisions">
              <li v-for="decision in item.decisions" :key="decision">{{ decision }}</li>
            </ul>
            <ul class="pj__stack">
              <li v-for="tech in item.stack" :key="tech">{{ tech }}</li>
            </ul>
            <a
              v-if="item.links?.length"
              class="pj__link"
              :href="item.links[0].url"
              target="_blank"
              rel="noreferrer"
              @click.stop
            >
              {{ item.links[0].label }} ↗
            </a>
          </div>
        </div>
      </li>
    </ul>
  </section>
</template>

<script setup>
  import { ref } from 'vue';
  import SectionHeading from './SectionHeading.vue';
  import { reveal } from '../directives/reveal';
  import { resume } from '../data/resume';

  const vReveal = reveal;

  const projectItems = resume.timeline
    .filter((item) => item.type === 'project')
    .sort((a, b) => (a.start < b.start ? 1 : -1));

  const flipped = ref([]);

  const isFlipped = (id) => flipped.value.includes(id);

  const toggle = (id) => {
    flipped.value = isFlipped(id)
      ? flipped.value.filter((item) => item !== id)
      : [...flipped.value, id];
  };
</script>

<style scoped lang="scss">
  .pj {
    max-width: var(--rp-content);
    margin: 0 auto;
    padding: var(--rp-9) var(--rp-5) 0;
  }

  .pj__deck {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: var(--rp-4);
  }

  .pj__card {
    perspective: 1400px;
  }

  .pj__flipper {
    position: relative;
    height: 360px;
    transform-style: preserve-3d;
    transition: transform var(--rp-dur-3) var(--rp-ease);
    cursor: pointer;

    &:focus-visible {
      outline: 1px solid var(--rp-accent);
      outline-offset: 3px;
    }
  }

  .pj__card.is-flipped .pj__flipper {
    transform: rotateY(180deg);
  }

  .pj__face {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    padding: var(--rp-5);
    border: 1px solid var(--rp-line);
    background: var(--rp-surface);
    backface-visibility: hidden;
    overflow: hidden;
  }

  .pj__back {
    transform: rotateY(180deg);
    background: var(--rp-bg-soft);
    border-color: var(--rp-accent-line);
  }

  .pj__head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: var(--rp-2);
    margin-bottom: var(--rp-4);
  }

  .pj__index {
    font-family: var(--rp-font-mono);
    font-size: var(--rp-fs-tag);
    color: var(--rp-accent);
    letter-spacing: 0.08em;
  }

  .pj__period {
    font-family: var(--rp-font-mono);
    font-size: var(--rp-fs-tag);
    color: var(--rp-text-3);
  }

  .pj__title {
    font-size: var(--rp-fs-title);
    font-weight: 600;
    line-height: 1.3;
  }

  .pj__role {
    margin-top: var(--rp-1);
    font-size: var(--rp-fs-meta);
    color: var(--rp-text-3);
  }

  .pj__problem {
    margin-top: var(--rp-4);
    font-size: var(--rp-fs-meta);
    color: var(--rp-text-2);
    line-height: 1.7;
  }

  .pj__cue {
    margin-top: auto;
    padding-top: var(--rp-4);
    font-size: var(--rp-fs-tag);
    color: var(--rp-text-3);
  }

  .pj__results li {
    position: relative;
    padding-left: var(--rp-4);
    margin-bottom: var(--rp-2);
    font-size: var(--rp-fs-body);
    color: var(--rp-text);

    &::before {
      content: '';
      position: absolute;
      left: 0;
      top: 0.7em;
      width: 8px;
      height: 1px;
      background: var(--rp-accent);
    }
  }

  .pj__sub {
    margin-top: var(--rp-3);
    margin-bottom: var(--rp-2);
    font-family: var(--rp-font-mono);
    font-size: var(--rp-fs-tag);
    color: var(--rp-text-3);
    letter-spacing: 0.08em;
  }

  .pj__decisions li {
    position: relative;
    padding-left: var(--rp-4);
    margin-bottom: var(--rp-1);
    font-size: var(--rp-fs-meta);
    color: var(--rp-text-2);

    &::before {
      content: '';
      position: absolute;
      left: 0;
      top: 0.7em;
      width: 6px;
      height: 1px;
      background: var(--rp-line-2);
    }
  }

  .pj__stack {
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

  .pj__link {
    margin-top: auto;
    padding-top: var(--rp-3);
    font-size: var(--rp-fs-meta);
    color: var(--rp-accent);
  }

  @media (max-width: 1080px) {
    .pj__deck {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @media (max-width: 720px) {
    .pj {
      padding-top: var(--rp-8);
    }

    .pj__deck {
      grid-template-columns: 1fr;
    }

    .pj__flipper {
      height: 380px;
    }
  }

  // 减少动效时不做翻转动画，直接切换正反面
  @media (prefers-reduced-motion: reduce) {
    .pj__flipper {
      transition: none;
    }
  }
</style>
