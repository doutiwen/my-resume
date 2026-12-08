<template>
  <footer class="summary-bar">
    <div class="summary-bar__left">
      <span class="summary-bar__preset">{{ presetName || '自定义配置' }}</span>
      <span class="summary-bar__stat"><b>{{ project.stats.files }}</b> 文件</span>
      <span class="summary-bar__stat"><b>{{ project.stats.dirs }}</b> 目录</span>
      <span class="summary-bar__stat"><b>{{ project.stats.deps + project.stats.devDeps }}</b> 依赖</span>
      <span class="summary-bar__stat"><b>{{ project.stats.rules }}</b> 条规则</span>
      <span class="summary-bar__stat"><b>{{ project.stats.loc }}</b> 行</span>
      <span v-if="hasDiff" class="summary-bar__diff">
        本次变更 +{{ diff.summary.added }} ~{{ diff.summary.modified }} -{{ diff.summary.removed }}
      </span>
    </div>

    <div class="summary-bar__right">
      <button
        class="sc-btn sc-btn--primary download-btn"
        :disabled="downloading"
        @click="$emit('download')"
      >
        {{ downloading ? '打包中…' : '下载 ZIP' }}
      </button>
      <button class="health" :class="{ 'has-error': project.errorCount }" @click="$emit('open-checks')">
        <span class="health__dot" :class="healthTone"></span>
        体检
        <em v-if="project.errorCount">{{ project.errorCount }} 错</em>
        <em v-else-if="project.warnCount">{{ project.warnCount }} 警</em>
        <em v-else>通过</em>
      </button>
      <button class="sc-btn" @click="$emit('open-rules')">全部规则</button>
      <button class="sc-btn" @click="$emit('copy')">复制命令</button>
      <button class="sc-btn" @click="$emit('share')">分享链接</button>
      <button class="sc-btn" @click="$emit('back')">返回预设</button>
    </div>
  </footer>
</template>

<script setup>
  import { computed } from 'vue';

  const props = defineProps({
    project: { type: Object, required: true },
    diff: { type: Object, default: null },
    presetName: { type: String, default: '' },
    downloading: { type: Boolean, default: false },
  });

  defineEmits(['open-checks', 'open-rules', 'copy', 'share', 'back', 'download']);

  const hasDiff = computed(() => {
    if (!props.diff) return false;
    const summary = props.diff.summary;
    return summary.added + summary.modified + summary.removed > 0;
  });

  const healthTone = computed(() => {
    if (props.project.errorCount) return 'is-error';
    if (props.project.warnCount) return 'is-warn';
    return 'is-ok';
  });
</script>

<style scoped>
  .summary-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    height: 44px;
    padding: 0 14px;
    border-top: 1px solid var(--sc-line);
    background: rgba(8, 14, 24, 0.94);
    backdrop-filter: blur(8px);
  }

  .summary-bar__left {
    display: flex;
    align-items: center;
    gap: 14px;
    min-width: 0;
    overflow: hidden;
  }

  .summary-bar__preset {
    flex-shrink: 0;
    color: var(--sc-accent);
    font-size: 12px;
    font-weight: 600;
  }

  .summary-bar__stat {
    flex-shrink: 0;
    color: var(--sc-faint);
    font-size: 11px;
  }

  .summary-bar__stat b {
    color: var(--sc-muted);
    font-family: var(--sc-mono);
    font-weight: 500;
  }

  .summary-bar__diff {
    overflow: hidden;
    color: var(--sc-mod);
    font-size: 10px;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .summary-bar__right {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  .download-btn:disabled {
    cursor: progress;
    opacity: 0.6;
  }

  .health {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 5px 10px;
    border: 1px solid var(--sc-line);
    border-radius: 6px;
    background: transparent;
    color: var(--sc-muted);
    font-size: 11px;
    cursor: pointer;
  }

  .health:hover {
    border-color: var(--sc-line-strong);
    color: var(--sc-text);
  }

  .health.has-error {
    border-color: rgba(255, 107, 129, 0.4);
  }

  .health__dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
  }

  .health__dot.is-ok {
    background: var(--sc-add);
  }

  .health__dot.is-warn {
    background: var(--sc-warn);
  }

  .health__dot.is-error {
    background: var(--sc-error);
  }

  .health em {
    color: var(--sc-faint);
    font-size: 10px;
    font-style: normal;
  }

  .health.has-error em {
    color: var(--sc-error);
  }
</style>
