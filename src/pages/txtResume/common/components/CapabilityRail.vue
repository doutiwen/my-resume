<template>
  <section id="capabilities" class="cap">
    <SectionHeading
      v-reveal
      num="03"
      title="能力"
      en="CAPABILITIES"
      desc="这些不是自评分数，而是从上面的经历里按标注汇总出来的证据条数。点开可以看具体支撑。"
    />

    <ul class="cap__list">
      <li
        v-for="(capability, index) in resume.capabilities"
        :key="capability.id"
        v-reveal
        class="cap__item"
        :class="{ 'is-open': openId === capability.id }"
      >
        <button
          class="cap__row"
          type="button"
          :aria-expanded="openId === capability.id"
          @click="toggle(capability.id)"
        >
          <span class="cap__index">{{ String(index + 1).padStart(2, '0') }}</span>
          <span class="cap__name">{{ capability.name }}</span>
          <span class="cap__desc">{{ capability.desc }}</span>
          <span class="cap__count">{{ evidence[capability.id].length }} 条证据</span>
        </button>

        <ul v-show="openId === capability.id" class="cap__evidence">
          <li v-for="(item, i) in evidence[capability.id]" :key="i" class="cap__evidence-item">
            <span class="cap__evidence-src">
              {{ item.entry.start }} · {{ item.entry.org }}
            </span>
            <p class="cap__evidence-text">{{ item.text }}</p>
          </li>
        </ul>
      </li>
    </ul>
  </section>
</template>

<script setup>
  import { ref } from 'vue';
  import SectionHeading from './SectionHeading.vue';
  import { reveal } from '../directives/reveal';
  import { resume, capabilityEvidence } from '../data/resume';

  const vReveal = reveal;

  const evidence = capabilityEvidence;
  const openId = ref('');

  const toggle = (id) => {
    openId.value = openId.value === id ? '' : id;
  };
</script>

<style scoped lang="scss">
  .cap {
    max-width: var(--rp-content);
    margin: 0 auto;
    padding: var(--rp-9) var(--rp-5) 0;
  }

  .cap__item {
    border-top: 1px solid var(--rp-line);

    &:last-child {
      border-bottom: 1px solid var(--rp-line);
    }
  }

  .cap__row {
    display: grid;
    grid-template-columns: 48px minmax(120px, 0.8fr) minmax(0, 1.6fr) auto;
    align-items: baseline;
    gap: var(--rp-4);
    width: 100%;
    padding: var(--rp-4) 0;
    text-align: left;
    transition: color var(--rp-dur-1) var(--rp-ease);

    &:hover .cap__name {
      color: var(--rp-accent);
    }

    &:focus-visible {
      outline: 1px solid var(--rp-accent);
      outline-offset: 4px;
    }
  }

  .cap__index {
    font-family: var(--rp-font-mono);
    font-size: var(--rp-fs-tag);
    color: var(--rp-text-3);
  }

  .cap__name {
    font-size: var(--rp-fs-title);
    font-weight: 600;
    transition: color var(--rp-dur-1) var(--rp-ease);
  }

  .cap__desc {
    font-size: var(--rp-fs-meta);
    color: var(--rp-text-3);
  }

  .cap__count {
    font-family: var(--rp-font-mono);
    font-size: var(--rp-fs-tag);
    color: var(--rp-text-3);
    white-space: nowrap;
  }

  .cap__item.is-open .cap__name {
    color: var(--rp-accent);
  }

  .cap__evidence {
    padding: 0 0 var(--rp-5) 64px;
  }

  .cap__evidence-item {
    display: grid;
    grid-template-columns: 180px minmax(0, 1fr);
    gap: var(--rp-4);
    padding: var(--rp-2) 0;
    border-top: 1px dashed var(--rp-line);
  }

  .cap__evidence-src {
    font-family: var(--rp-font-mono);
    font-size: var(--rp-fs-tag);
    color: var(--rp-text-3);
  }

  .cap__evidence-text {
    font-size: var(--rp-fs-meta);
    color: var(--rp-text-2);
    line-height: 1.7;
  }

  @media (max-width: 860px) {
    .cap__row {
      grid-template-columns: 36px minmax(0, 1fr) auto;
      row-gap: var(--rp-1);
    }

    .cap__desc {
      grid-column: 2 / 3;
    }

    .cap__evidence {
      padding-left: 0;
    }

    .cap__evidence-item {
      grid-template-columns: 1fr;
      gap: var(--rp-1);
    }
  }
</style>
