<template>
  <div class="node-detail">
    <template v-if="node">
      <div class="node-detail__head">
        <div class="node-detail__path">
          <span class="node-detail__type">{{ node.type === 'dir' ? '目录' : '文件' }}</span>
          <span class="node-detail__name">{{ node.name }}</span>
        </div>
        <div class="node-detail__badges">
          <span v-if="status" class="status-badge" :class="`status-${status}`">{{ statusLabel(status) }}</span>
          <span v-if="node.lang" class="sc-chip">{{ node.lang }}</span>
          <button class="sc-btn" @click="copyPath">{{ copied ? '已复制' : '复制路径' }}</button>
        </div>
      </div>

      <p class="node-detail__full-path">{{ node.path || project.displayName }}</p>

      <section class="node-detail__section">
        <h4>用途</h4>
        <p class="node-detail__purpose">{{ node.purpose }}</p>
      </section>

      <!-- 目录：列出直接子项，方便从说明里继续下钻 -->
      <section v-if="node.type === 'dir'" class="node-detail__section">
        <h4>包含内容</h4>
        <ul class="child-list">
          <li v-for="child in node.children.slice(0, 14)" :key="child.path" @click="$emit('select', child.path)">
            <span class="child-list__name" :class="{ 'is-dir': child.type === 'dir' }">
              {{ child.name }}{{ child.type === 'dir' ? '/' : '' }}
            </span>
            <span class="child-list__purpose">{{ child.purpose }}</span>
          </li>
        </ul>
        <p v-if="node.children.length > 14" class="node-detail__more">
          还有 {{ node.children.length - 14 }} 项，请在目录树中查看
        </p>
      </section>

      <!-- 文件：来源选项 + 规则链 + 代码 -->
      <template v-if="node.type === 'file'">
        <section v-if="sources.length" class="node-detail__section">
          <h4>来源选项</h4>
          <div class="source-chips">
            <span v-for="source in sources" :key="source.optionId" class="sc-chip sc-chip--accent">
              {{ source.optionLabel }} · {{ source.valueLabel }}
            </span>
          </div>
        </section>

        <section v-if="node.traces && node.traces.length" class="node-detail__section">
          <div class="section-head">
            <h4>规则链</h4>
            <button v-if="node.traces.length > 6" class="sc-btn" @click="$emit('open-rules')">全部规则</button>
          </div>
          <ol class="trace-list">
            <li v-for="(trace, index) in node.traces.slice(0, 6)" :key="`${trace.ruleId}-${index}`">
              <span class="trace-dot" :class="`tone-${actionTone(trace.action)}`"></span>
              <div class="trace-body">
                <div class="trace-title">
                  <span class="trace-action" :class="`tone-${actionTone(trace.action)}`">{{ actionLabel(trace.action) }}</span>
                  <span class="trace-rule">{{ trace.ruleLabel }}</span>
                </div>
                <p v-if="trace.note" class="trace-note">{{ trace.note }}</p>
              </div>
            </li>
          </ol>
          <p v-if="node.traces.length > 6" class="node-detail__more">
            其余 {{ node.traces.length - 6 }} 条记录可在「全部规则」中查看
          </p>
        </section>

        <section v-if="node.content" class="node-detail__section">
          <div class="section-head">
            <h4>代码预览</h4>
            <button class="sc-btn" @click="showCode = !showCode">{{ showCode ? '收起' : '查看代码' }}</button>
          </div>
          <CodePreview v-if="showCode" :code="node.content" :lang="node.lang" />
        </section>
      </template>
    </template>

    <div v-else class="node-detail__empty">
      <p>从目录树中选择一个文件或目录</p>
      <span>右侧会展示它的用途、来源选项与命中规则</span>
    </div>
  </div>
</template>

<script setup>
  import { computed, ref, watch } from 'vue';
  import CodePreview from './CodePreview.vue';
  import { getOption, getOptionValue } from '../core/options.js';
  import { actionLabel, actionTone, statusLabel } from '../utils/format.js';

  const props = defineProps({
    node: { type: Object, default: null },
    project: { type: Object, required: true },
    status: { type: String, default: '' },
  });

  defineEmits(['select', 'open-rules']);

  const showCode = ref(true);
  const copied = ref(false);

  // 切换文件时重新展开代码
  watch(
    () => props.node?.path,
    () => {
      showCode.value = true;
      copied.value = false;
    },
  );

  // 从溯源记录反推来源选项，按选项去重
  const sources = computed(() => {
    const traces = props.node?.traces || [];
    const seen = new Set();
    const result = [];
    traces.forEach((trace) => {
      if (!trace.optionId || seen.has(trace.optionId)) return;
      seen.add(trace.optionId);
      const option = getOption(trace.optionId);
      const value = getOptionValue(trace.optionId, trace.valueId);
      if (!option) return;
      result.push({
        optionId: trace.optionId,
        optionLabel: option.label,
        valueLabel: value ? value.label : trace.valueId,
      });
    });
    return result;
  });

  async function copyPath() {
    try {
      await navigator.clipboard.writeText(props.node?.path || '');
      copied.value = true;
      window.setTimeout(() => {
        copied.value = false;
      }, 1500);
    } catch (error) {
      copied.value = false;
    }
  }
</script>

<style scoped>
  .node-detail {
    display: flex;
    flex-direction: column;
    gap: 16px;
    height: 100%;
    padding: 14px;
    overflow: auto;
  }

  .node-detail__head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 10px;
  }

  .node-detail__path {
    display: flex;
    align-items: baseline;
    gap: 8px;
    min-width: 0;
  }

  .node-detail__type {
    padding: 1px 6px;
    border: 1px solid var(--sc-line);
    border-radius: 4px;
    color: var(--sc-faint);
    font-size: 10px;
  }

  .node-detail__name {
    overflow: hidden;
    color: var(--sc-text);
    font-size: 15px;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .node-detail__badges {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  .status-badge {
    padding: 2px 6px;
    border-radius: 4px;
    font-size: 10px;
  }

  .status-A {
    background: rgba(69, 214, 127, 0.14);
    color: var(--sc-add);
  }

  .status-M {
    background: rgba(240, 180, 90, 0.14);
    color: var(--sc-mod);
  }

  .status-D {
    background: rgba(255, 107, 129, 0.14);
    color: var(--sc-del);
  }

  .node-detail__full-path {
    margin-top: -8px;
    color: var(--sc-faint);
    font-family: var(--sc-mono);
    font-size: 11px;
    word-break: break-all;
  }

  .node-detail__section h4 {
    margin: 0 0 8px;
    color: var(--sc-muted);
    font-size: 11px;
    font-weight: 500;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .node-detail__purpose {
    margin: 0;
    color: var(--sc-text);
    font-size: 13px;
    line-height: 1.7;
  }

  .section-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 8px;
  }

  .section-head h4 {
    margin: 0;
  }

  .source-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .trace-list {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin: 0;
    padding: 0 0 0 4px;
    list-style: none;
  }

  .trace-list li {
    display: flex;
    gap: 10px;
    position: relative;
  }

  .trace-list li:not(:last-child)::before {
    content: '';
    position: absolute;
    top: 12px;
    left: 3px;
    width: 1px;
    height: calc(100% + 6px);
    background: var(--sc-line);
  }

  .trace-dot {
    flex-shrink: 0;
    width: 7px;
    height: 7px;
    margin-top: 6px;
    border-radius: 50%;
    background: var(--sc-faint);
  }

  .trace-body {
    min-width: 0;
  }

  .trace-title {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .trace-action {
    padding: 0 5px;
    border-radius: 3px;
    background: rgba(110, 168, 254, 0.12);
    font-size: 10px;
    line-height: 16px;
  }

  .trace-rule {
    color: var(--sc-text);
    font-size: 12px;
  }

  .trace-note {
    margin: 2px 0 0;
    color: var(--sc-faint);
    font-size: 11px;
  }

  .tone-add {
    color: var(--sc-add);
  }

  .tone-mod {
    color: var(--sc-mod);
  }

  .tone-accent {
    color: var(--sc-accent);
  }

  .tone-accent-2 {
    color: var(--sc-accent-2);
  }

  .tone-error {
    color: var(--sc-error);
  }

  .trace-dot.tone-add {
    background: var(--sc-add);
  }

  .trace-dot.tone-mod {
    background: var(--sc-mod);
  }

  .trace-dot.tone-accent {
    background: var(--sc-accent);
  }

  .trace-dot.tone-accent-2 {
    background: var(--sc-accent-2);
  }

  .child-list {
    display: flex;
    flex-direction: column;
    gap: 2px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .child-list li {
    display: flex;
    align-items: baseline;
    gap: 8px;
    padding: 5px 6px;
    border-radius: 5px;
    cursor: pointer;
  }

  .child-list li:hover {
    background: rgba(110, 168, 254, 0.08);
  }

  .child-list__name {
    flex-shrink: 0;
    color: var(--sc-accent-2);
    font-family: var(--sc-mono);
    font-size: 11px;
  }

  .child-list__name.is-dir {
    color: var(--sc-warn);
  }

  .child-list__purpose {
    overflow: hidden;
    color: var(--sc-faint);
    font-size: 11px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .node-detail__more {
    margin: 8px 0 0;
    color: var(--sc-faint);
    font-size: 11px;
  }

  .node-detail__empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 8px;
    height: 100%;
    color: var(--sc-muted);
    font-size: 13px;
    text-align: center;
  }

  .node-detail__empty span {
    color: var(--sc-faint);
    font-size: 11px;
  }
</style>
