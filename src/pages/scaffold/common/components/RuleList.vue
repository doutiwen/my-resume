<template>
  <div class="rule-list">
    <div class="rule-list__toolbar">
      <input v-model="keyword" type="text" placeholder="搜索规则" />
      <label class="rule-list__toggle">
        <input v-model="activeOnly" type="checkbox" />
        只看启用
      </label>
      <span class="rule-list__count">{{ filteredRules.length }} / {{ rules.length }}</span>
    </div>

    <section v-for="group in groups" :key="group.id" class="rule-group">
      <h4>
        {{ group.label }}
        <span>{{ group.active }}/{{ group.total }}</span>
      </h4>
      <ul>
        <li v-for="rule in group.rules" :key="rule.id" :class="{ 'is-inactive': !rule.active }">
          <span class="rule-dot" :class="{ 'is-on': rule.active }"></span>
          <div class="rule-body">
            <div class="rule-title">
              <span>{{ rule.label }}</span>
              <span class="rule-id">{{ rule.id }}</span>
            </div>
            <p class="rule-reason">{{ rule.reason }}</p>
          </div>
          <div class="rule-meta">
            <span v-if="rule.nodeCount">{{ rule.nodeCount }} 文件</span>
            <span v-if="rule.deps.length">{{ rule.deps.length }} 依赖</span>
          </div>
        </li>
      </ul>
    </section>

    <p v-if="!filteredRules.length" class="rule-list__empty">没有匹配的规则</p>
  </div>
</template>

<script setup>
  import { computed, ref } from 'vue';
  import { OPTION_GROUPS } from '../core/options.js';

  const props = defineProps({
    rules: { type: Array, required: true },
  });

  const keyword = ref('');
  const activeOnly = ref(false);

  const filteredRules = computed(() => {
    const query = keyword.value.trim().toLowerCase();
    return props.rules.filter((rule) => {
      if (activeOnly.value && !rule.active) return false;
      if (!query) return true;
      return `${rule.label} ${rule.id} ${rule.reason}`.toLowerCase().includes(query);
    });
  });

  // 按配置分组聚合，展示每组的启用比例
  const groups = computed(() =>
    OPTION_GROUPS.map((group) => {
      const rules = filteredRules.value.filter((rule) => rule.group === group.id);
      const total = props.rules.filter((rule) => rule.group === group.id);
      return {
        id: group.id,
        label: group.label,
        rules,
        total: total.length,
        active: total.filter((rule) => rule.active).length,
      };
    }).filter((group) => group.rules.length > 0),
  );
</script>

<style scoped>
  .rule-list {
    color: var(--sc-muted);
    font-size: 12px;
  }

  .rule-list__toolbar {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-bottom: 14px;
  }

  .rule-list__toolbar input[type='text'] {
    flex: 1;
    padding: 6px 9px;
    border: 1px solid var(--sc-line);
    border-radius: 6px;
    outline: none;
    background: rgba(4, 9, 16, 0.5);
    color: var(--sc-text);
    font-size: 12px;
  }

  .rule-list__toolbar input[type='text']:focus {
    border-color: var(--sc-line-strong);
  }

  .rule-list__toggle {
    display: flex;
    align-items: center;
    gap: 5px;
    color: var(--sc-faint);
    font-size: 11px;
    cursor: pointer;
  }

  .rule-list__count {
    color: var(--sc-faint);
    font-family: var(--sc-mono);
    font-size: 10px;
  }

  .rule-group {
    margin-bottom: 16px;
  }

  .rule-group h4 {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0 0 6px;
    color: var(--sc-text);
    font-size: 11px;
    letter-spacing: 0.08em;
  }

  .rule-group h4 span {
    color: var(--sc-faint);
    font-family: var(--sc-mono);
  }

  .rule-group ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .rule-group li {
    display: flex;
    align-items: flex-start;
    gap: 9px;
    padding: 7px 8px;
    border-radius: 6px;
  }

  .rule-group li:hover {
    background: rgba(110, 168, 254, 0.06);
  }

  .rule-group li.is-inactive {
    opacity: 0.55;
  }

  .rule-dot {
    flex-shrink: 0;
    width: 6px;
    height: 6px;
    margin-top: 6px;
    border-radius: 50%;
    background: var(--sc-faint);
  }

  .rule-dot.is-on {
    background: var(--sc-accent);
    box-shadow: 0 0 6px rgba(62, 224, 197, 0.6);
  }

  .rule-body {
    flex: 1;
    min-width: 0;
  }

  .rule-title {
    display: flex;
    align-items: baseline;
    gap: 8px;
  }

  .rule-title span:first-child {
    color: var(--sc-text);
  }

  .rule-id {
    color: var(--sc-faint);
    font-family: var(--sc-mono);
    font-size: 9.5px;
  }

  .rule-reason {
    margin: 2px 0 0;
    color: var(--sc-faint);
    font-size: 10.5px;
  }

  .rule-meta {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 2px;
    flex-shrink: 0;
    color: var(--sc-faint);
    font-size: 10px;
  }

  .rule-list__empty {
    padding: 40px 0;
    color: var(--sc-faint);
    text-align: center;
  }
</style>
