<template>
  <div class="check-list">
    <div class="check-list__summary">
      <span class="check-pill level-error">错误 {{ counts.error }}</span>
      <span class="check-pill level-warn">警告 {{ counts.warn }}</span>
      <span class="check-pill level-info">提示 {{ counts.info }}</span>
    </div>

    <div v-if="!checks.length" class="check-list__empty">
      <p>没有发现问题</p>
      <span>依赖闭合、引用路径、入口装配与结构约束均已通过</span>
    </div>

    <section v-for="group in groups" :key="group.level" class="check-group">
      <h4 :class="`level-${group.level}`">{{ group.label }} · {{ group.items.length }}</h4>
      <ul>
        <li v-for="(item, index) in group.items" :key="`${item.id}-${index}`">
          <span class="check-level" :class="`level-${item.level}`">{{ item.level === 'error' ? 'E' : item.level === 'warn' ? 'W' : 'I' }}</span>
          <div class="check-body">
            <p class="check-message">{{ item.message }}</p>
            <p v-if="item.suggestion" class="check-suggestion">建议：{{ item.suggestion }}</p>
            <div v-if="item.paths.length" class="check-paths">
              <button v-for="path in item.paths.slice(0, 4)" :key="path" @click="$emit('select-path', path)">
                {{ path }}
              </button>
              <span v-if="item.paths.length > 4">等 {{ item.paths.length }} 个文件</span>
            </div>
          </div>
        </li>
      </ul>
    </section>
  </div>
</template>

<script setup>
  import { computed } from 'vue';
  import { LEVEL_META } from '../utils/format.js';

  const props = defineProps({
    checks: { type: Array, default: () => [] },
  });

  defineEmits(['select-path']);

  const counts = computed(() => ({
    error: props.checks.filter((item) => item.level === 'error').length,
    warn: props.checks.filter((item) => item.level === 'warn').length,
    info: props.checks.filter((item) => item.level === 'info').length,
  }));

  const groups = computed(() =>
    ['error', 'warn', 'info']
      .map((level) => ({
        level,
        label: LEVEL_META[level].label,
        items: props.checks.filter((item) => item.level === level),
      }))
      .filter((group) => group.items.length > 0),
  );
</script>

<style scoped>
  .check-list {
    color: var(--sc-muted);
    font-size: 12px;
  }

  .check-list__summary {
    display: flex;
    gap: 8px;
    margin-bottom: 16px;
  }

  .check-pill {
    padding: 3px 10px;
    border: 1px solid var(--sc-line);
    border-radius: 999px;
    font-size: 10.5px;
  }

  .check-pill.level-error {
    border-color: rgba(255, 107, 129, 0.4);
    color: var(--sc-error);
  }

  .check-pill.level-warn {
    border-color: rgba(240, 180, 90, 0.4);
    color: var(--sc-warn);
  }

  .check-pill.level-info {
    color: var(--sc-muted);
  }

  .check-group h4 {
    margin: 0 0 6px;
    font-size: 11px;
    letter-spacing: 0.08em;
  }

  .check-group h4.level-error {
    color: var(--sc-error);
  }

  .check-group h4.level-warn {
    color: var(--sc-warn);
  }

  .check-group h4.level-info {
    color: var(--sc-muted);
  }

  .check-group ul {
    margin: 0 0 16px;
    padding: 0;
    list-style: none;
  }

  .check-group li {
    display: flex;
    gap: 9px;
    padding: 8px;
    border-radius: 6px;
  }

  .check-group li:hover {
    background: rgba(110, 168, 254, 0.06);
  }

  .check-level {
    flex-shrink: 0;
    width: 18px;
    height: 18px;
    border-radius: 3px;
    font-family: var(--sc-mono);
    font-size: 10px;
    line-height: 18px;
    text-align: center;
  }

  .check-level.level-error {
    background: rgba(255, 107, 129, 0.16);
    color: var(--sc-error);
  }

  .check-level.level-warn {
    background: rgba(240, 180, 90, 0.16);
    color: var(--sc-warn);
  }

  .check-level.level-info {
    background: rgba(110, 168, 254, 0.14);
    color: var(--sc-accent-2);
  }

  .check-body {
    flex: 1;
    min-width: 0;
  }

  .check-message {
    margin: 0;
    color: var(--sc-text);
    font-size: 12px;
    line-height: 1.6;
  }

  .check-suggestion {
    margin: 3px 0 0;
    color: var(--sc-faint);
    font-size: 10.5px;
  }

  .check-paths {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
    margin-top: 6px;
  }

  .check-paths button {
    padding: 1px 6px;
    border: 1px solid var(--sc-line);
    border-radius: 4px;
    background: transparent;
    color: var(--sc-accent-2);
    font-family: var(--sc-mono);
    font-size: 9.5px;
    cursor: pointer;
  }

  .check-paths button:hover {
    border-color: var(--sc-line-strong);
  }

  .check-paths span {
    color: var(--sc-faint);
    font-size: 9.5px;
  }

  .check-list__empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 6px;
    padding: 50px 0;
    color: var(--sc-muted);
    text-align: center;
  }

  .check-list__empty span {
    color: var(--sc-faint);
    font-size: 11px;
  }
</style>
