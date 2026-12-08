<template>
  <section id="skills" class="sk">
    <SectionHeading
      v-reveal
      num="04"
      title="技能与教育"
      en="SKILLS & EDUCATION"
      desc="技能按用途分组，只标熟练度与使用年限，不做百分比。"
    />

    <div class="sk__grid">
      <div v-for="group in resume.skills" :key="group.group" v-reveal class="sk__group">
        <h3 class="sk__group-title">{{ group.group }}</h3>
        <ul class="sk__items">
          <li v-for="item in group.items" :key="item.name" class="sk__item">
            <span class="sk__name">{{ item.name }}</span>
            <span class="sk__level">{{ item.level }} · {{ item.years }} 年</span>
          </li>
        </ul>
      </div>
    </div>

    <ul class="sk__edu">
      <li v-for="edu in eduItems" :key="edu.id" v-reveal class="sk__edu-row">
        <span class="sk__edu-period">{{ edu.start }} — {{ edu.end }}</span>
        <div class="sk__edu-main">
          <h3 class="sk__edu-school">{{ edu.org }}</h3>
          <p class="sk__edu-major">{{ edu.title }}</p>
        </div>
        <p class="sk__edu-note">{{ edu.bullets[0].text }}</p>
      </li>
    </ul>
  </section>
</template>

<script setup>
  import SectionHeading from './SectionHeading.vue';
  import { reveal } from '../directives/reveal';
  import { resume } from '../data/resume';

  const vReveal = reveal;

  const eduItems = resume.timeline
    .filter((item) => item.type === 'edu')
    .sort((a, b) => (a.start < b.start ? 1 : -1));
</script>

<style scoped lang="scss">
  .sk {
    max-width: var(--rp-content);
    margin: 0 auto;
    padding: var(--rp-9) var(--rp-5) 0;
  }

  .sk__grid {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: var(--rp-5);
  }

  .sk__group-title {
    padding-bottom: var(--rp-2);
    margin-bottom: var(--rp-3);
    border-bottom: 1px solid var(--rp-line);
    font-family: var(--rp-font-mono);
    font-size: var(--rp-fs-tag);
    letter-spacing: 0.14em;
    color: var(--rp-text-3);
    text-transform: uppercase;
  }

  .sk__item {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: var(--rp-2);
    padding: var(--rp-1) 0;
  }

  .sk__name {
    font-size: var(--rp-fs-meta);
    color: var(--rp-text-2);
  }

  .sk__level {
    font-family: var(--rp-font-mono);
    font-size: var(--rp-fs-tag);
    color: var(--rp-text-3);
    white-space: nowrap;
  }

  .sk__edu {
    margin-top: var(--rp-8);
    border-top: 1px solid var(--rp-line);
  }

  .sk__edu-row {
    display: grid;
    grid-template-columns: 140px minmax(180px, 0.9fr) minmax(0, 1.4fr);
    gap: var(--rp-4);
    align-items: baseline;
    padding: var(--rp-4) 0;
    border-bottom: 1px solid var(--rp-line);
  }

  .sk__edu-period {
    font-family: var(--rp-font-mono);
    font-size: var(--rp-fs-tag);
    color: var(--rp-accent);
  }

  .sk__edu-school {
    font-size: var(--rp-fs-body);
    font-weight: 600;
  }

  .sk__edu-major {
    margin-top: var(--rp-1);
    font-size: var(--rp-fs-meta);
    color: var(--rp-text-3);
  }

  .sk__edu-note {
    font-size: var(--rp-fs-meta);
    color: var(--rp-text-2);
  }

  @media (max-width: 1080px) {
    .sk__grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @media (max-width: 860px) {
    .sk__edu-row {
      grid-template-columns: 1fr;
      gap: var(--rp-1);
    }
  }

  @media (max-width: 520px) {
    .sk__grid {
      grid-template-columns: 1fr;
    }
  }
</style>
