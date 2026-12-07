<template>
  <div class="option-panel">
    <div class="option-panel__head">
      <div>
        <strong>配置</strong>
        <span class="option-panel__sub">切换后右侧会实时重算</span>
      </div>
      <button
        v-if="adjustments.length"
        class="option-panel__adjust"
        @click="$emit('open-checks')"
      >
        自动调整 {{ adjustments.length }} 项
      </button>
    </div>

    <div class="option-panel__body">
      <section v-for="group in groups" :key="group.id" class="group">
        <button class="group__head" @click="toggle(group.id)">
          <span class="group__arrow">{{ openGroups.has(group.id) ? '▾' : '▸' }}</span>
          <span class="group__label">{{ group.label }}</span>
          <span class="group__hint">{{ group.hint }}</span>
        </button>

        <div v-if="openGroups.has(group.id)" class="group__body">
          <div v-for="option in group.options" :key="option.id" class="option">
            <div class="option__label">
              <span>{{ option.label }}</span>
              <span v-if="adjustedOptions.has(option.id)" class="option__flag" title="该选项被上游规则自动调整过">调整</span>
            </div>

            <div class="option__values">
              <button
                v-for="value in availableValues(option.id)"
                :key="value.id"
                class="value-btn"
                :class="{ 'is-active': selections[option.id] === value.id }"
                :title="value.desc"
                @click="$emit('change', { optionId: option.id, valueId: value.id })"
              >
                {{ value.label }}
                <em v-if="value.recommended && selections[option.id] !== value.id" class="value-btn__rec">荐</em>
              </button>
            </div>

            <p v-if="selectedValue(option.id)" class="option__desc">
              {{ selectedValue(option.id).desc }}
            </p>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup>
  import { computed, reactive } from 'vue';
  import { OPTION_GROUPS, getOptionValue, getAvailableValues } from '../core/options.js';

  const props = defineProps({
    selections: { type: Object, required: true },
    adjustments: { type: Array, default: () => [] },
  });

  defineEmits(['change', 'open-checks']);

  const groups = OPTION_GROUPS;

  // 默认展开基础与架构，生态与工程化折叠，避免一屏塞满开关
  const openGroups = reactive(new Set(['base', 'arch']));

  function toggle(groupId) {
    if (openGroups.has(groupId)) openGroups.delete(groupId);
    else openGroups.add(groupId);
  }

  // 只展示当前框架可用的取值
  function availableValues(optionId) {
    return getAvailableValues(optionId, props.selections.framework);
  }

  function selectedValue(optionId) {
    return getOptionValue(optionId, props.selections[optionId]);
  }

  const adjustedOptions = computed(() => new Set(props.adjustments.map((item) => item.optionId)));
</script>

<style scoped>
  .option-panel {
    display: flex;
    flex-direction: column;
    height: 100%;
    min-height: 0;
  }

  .option-panel__head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 13px 14px;
    border-bottom: 1px solid var(--sc-line);
  }

  .option-panel__head strong {
    font-size: 13px;
    letter-spacing: 0.04em;
  }

  .option-panel__sub {
    margin-left: 8px;
    color: var(--sc-faint);
    font-size: 10px;
  }

  .option-panel__adjust {
    padding: 3px 7px;
    border: 1px solid rgba(240, 180, 90, 0.4);
    border-radius: 4px;
    background: var(--sc-warn-soft);
    color: var(--sc-warn);
    font-size: 10px;
    cursor: pointer;
  }

  .option-panel__body {
    flex: 1;
    overflow: auto;
    padding-bottom: 18px;
  }

  .group {
    border-bottom: 1px solid var(--sc-line);
  }

  .group__head {
    display: flex;
    align-items: center;
    gap: 7px;
    width: 100%;
    padding: 11px 14px;
    border: none;
    background: transparent;
    color: var(--sc-text);
    cursor: pointer;
    text-align: left;
  }

  .group__head:hover {
    background: rgba(110, 168, 254, 0.05);
  }

  .group__arrow {
    color: var(--sc-faint);
    font-size: 10px;
  }

  .group__label {
    font-size: 12px;
    font-weight: 600;
    letter-spacing: 0.06em;
  }

  .group__hint {
    overflow: hidden;
    color: var(--sc-faint);
    font-size: 10px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .group__body {
    padding: 0 14px 10px;
  }

  .option {
    padding: 8px 0;
  }

  .option + .option {
    border-top: 1px dashed rgba(110, 168, 254, 0.1);
  }

  .option__label {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-bottom: 6px;
    color: var(--sc-muted);
    font-size: 11px;
  }

  .option__flag {
    padding: 0 4px;
    border-radius: 3px;
    background: var(--sc-warn-soft);
    color: var(--sc-warn);
    font-size: 9px;
    line-height: 14px;
  }

  .option__values {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }

  .value-btn {
    position: relative;
    padding: 4px 8px;
    border: 1px solid var(--sc-line);
    border-radius: 5px;
    background: rgba(4, 9, 16, 0.4);
    color: var(--sc-muted);
    font-size: 11px;
    cursor: pointer;
    transition: all 0.15s ease;
  }

  .value-btn:hover {
    border-color: var(--sc-line-strong);
    color: var(--sc-text);
  }

  .value-btn.is-active {
    border-color: rgba(62, 224, 197, 0.6);
    background: var(--sc-accent-soft);
    color: var(--sc-accent);
  }

  .value-btn__rec {
    position: absolute;
    top: -6px;
    right: -5px;
    padding: 0 3px;
    border-radius: 3px;
    background: rgba(62, 224, 197, 0.2);
    color: var(--sc-accent);
    font-size: 8px;
    font-style: normal;
    line-height: 12px;
  }

  .option__desc {
    margin: 5px 0 0;
    color: var(--sc-faint);
    font-size: 10.5px;
    line-height: 1.5;
  }
</style>
