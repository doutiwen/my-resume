<template>
  <div class="landing">
    <header class="landing__top">
      <div class="landing__brand">
        <span class="landing__mark">▦</span>
        <span>SCAFFOLD STUDIO</span>
      </div>
      <button class="sc-btn" @click="$emit('about')">关于本页</button>
    </header>

    <div class="landing__hero">
      <p class="landing__eyebrow">FRONTEND ENGINEERING · 规则驱动的工程推导</p>
      <h1>
        选一套技术栈，<br />
        <span>现场推导出一个工程。</span>
      </h1>
      <p class="landing__desc">
        不是列技能清单，也不是拼贴目录截图。每一次配置都会经过规则合成、依赖推导与一致性自检，
        并解释每个文件为什么存在。选择起点：
      </p>
      <div class="landing__capabilities">
        <span>规则溯源</span>
        <span>片段装配</span>
        <span>一致性自检</span>
        <span>变更 diff</span>
      </div>
    </div>

    <div class="landing__grid">
      <button
        v-for="preset in presets"
        :key="preset.id"
        class="preset-card"
        :style="{ '--card-accent': preset.accent }"
        @click="$emit('select', preset.id)"
      >
        <div class="preset-card__head">
          <div>
            <h2>{{ preset.name }}</h2>
            <p>{{ preset.subtitle }}</p>
          </div>
          <span class="preset-card__arrow">→</span>
        </div>

        <p class="preset-card__desc">{{ preset.desc }}</p>

        <div class="preset-card__tags">
          <span v-for="tag in preset.tags" :key="tag">{{ tag }}</span>
        </div>

        <div class="preset-card__preview">
          <div
            v-for="(item, index) in preset.preview"
            :key="index"
            class="preview-line"
            :style="{ paddingLeft: `${item.depth * 10}px` }"
          >
            <span class="preview-caret">{{ item.type === 'dir' ? '▾' : '·' }}</span>
            <span :class="{ 'is-dir': item.type === 'dir' }">{{ item.name }}</span>
          </div>
        </div>

        <div class="preset-card__foot">
          <span>{{ preset.files }} 文件</span>
          <span>{{ preset.dirs }} 目录</span>
          <span>{{ preset.deps }} 依赖</span>
          <span :class="{ 'is-ok': !preset.errors, 'is-error': preset.errors }">
            {{ preset.errors ? `${preset.errors} 个问题` : '自检通过' }}
          </span>
          <em>{{ preset.proves }}</em>
        </div>
      </button>

      <button class="preset-card preset-card--minimal" @click="$emit('select', 'minimal')">
        <div class="preset-card__head">
          <div>
            <h2>从零开始</h2>
            <p>最小配置</p>
          </div>
          <span class="preset-card__arrow">→</span>
        </div>
        <p class="preset-card__desc">
          只保留 Vue 3 + TypeScript + Vite 的骨架，自己逐项叠加，适合看清每一步推导。
        </p>
        <div class="preset-card__tags">
          <span>Vue 3</span>
          <span>TypeScript</span>
          <span>Vite</span>
          <span>CSS</span>
        </div>
        <div class="preset-card__preview">
          <div v-for="(item, index) in minimalPreview" :key="index" class="preview-line" :style="{ paddingLeft: `${item.depth * 10}px` }">
            <span class="preview-caret">{{ item.type === 'dir' ? '▾' : '·' }}</span>
            <span :class="{ 'is-dir': item.type === 'dir' }">{{ item.name }}</span>
          </div>
        </div>
        <div class="preset-card__foot">
          <span>{{ minimalStats.files }} 文件</span>
          <span>{{ minimalStats.dirs }} 目录</span>
          <span>{{ minimalStats.deps }} 依赖</span>
          <span class="is-ok">自检通过</span>
          <em>按需裁剪</em>
        </div>
      </button>
    </div>

    <footer class="landing__foot">
      <span>演示工具：全部在浏览器内存中推导，不写磁盘、不安装依赖</span>
      <span>依赖版本取自内置目录，月份快照，不代表实时最新</span>
    </footer>
  </div>
</template>

<script setup>
  defineProps({
    presets: { type: Array, required: true },
    minimalPreview: { type: Array, default: () => [] },
    minimalStats: { type: Object, default: () => ({ files: 0, dirs: 0, deps: 0 }) },
  });

  defineEmits(['select', 'about']);
</script>

<style scoped>
  .landing {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    gap: 26px;
    height: 100%;
    padding: 26px clamp(20px, 5vw, 72px) 22px;
    overflow: auto;
  }

  .landing__top {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .landing__brand {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--sc-muted);
    font-family: var(--sc-mono);
    font-size: 11px;
    letter-spacing: 0.18em;
  }

  .landing__mark {
    color: var(--sc-accent);
    font-size: 16px;
  }

  .landing__hero {
    max-width: 860px;
  }

  .landing__eyebrow {
    margin: 0 0 14px;
    color: var(--sc-accent);
    font-family: var(--sc-mono);
    font-size: 11px;
    letter-spacing: 0.16em;
  }

  .landing__hero h1 {
    margin: 0;
    color: var(--sc-text);
    font-size: clamp(28px, 3.6vw, 46px);
    font-weight: 600;
    line-height: 1.25;
    letter-spacing: 0.01em;
  }

  .landing__hero h1 span {
    color: var(--sc-accent);
  }

  .landing__desc {
    max-width: 680px;
    margin: 16px 0 14px;
    color: var(--sc-muted);
    font-size: 13px;
    line-height: 1.9;
  }

  .landing__capabilities {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .landing__capabilities span {
    padding: 3px 10px;
    border: 1px solid var(--sc-line);
    border-radius: 999px;
    color: var(--sc-faint);
    font-size: 10.5px;
  }

  .landing__grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
    gap: 14px;
  }

  .preset-card {
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 16px;
    border: 1px solid var(--sc-line);
    border-radius: 12px;
    background: rgba(10, 19, 33, 0.72);
    color: var(--sc-text);
    cursor: pointer;
    text-align: left;
    overflow: hidden;
    transition: transform 0.18s ease, border-color 0.18s ease, box-shadow 0.18s ease;
  }

  .preset-card::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    width: 3px;
    height: 100%;
    background: var(--card-accent, var(--sc-accent));
    opacity: 0.7;
  }

  .preset-card:hover {
    transform: translateY(-2px);
    border-color: var(--card-accent, var(--sc-line-strong));
    box-shadow: 0 12px 34px rgba(0, 0, 0, 0.35);
  }

  .preset-card__head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 10px;
  }

  .preset-card__head h2 {
    margin: 0;
    font-size: 17px;
    font-weight: 600;
  }

  .preset-card__head p {
    margin: 3px 0 0;
    color: var(--card-accent, var(--sc-accent));
    font-size: 10.5px;
    letter-spacing: 0.06em;
  }

  .preset-card__arrow {
    color: var(--sc-faint);
    font-size: 15px;
  }

  .preset-card__desc {
    margin: 0;
    color: var(--sc-muted);
    font-size: 11.5px;
    line-height: 1.7;
  }

  .preset-card__tags {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }

  .preset-card__tags span {
    padding: 1px 7px;
    border: 1px solid var(--sc-line);
    border-radius: 999px;
    color: var(--sc-faint);
    font-size: 9.5px;
  }

  .preset-card__preview {
    padding: 8px 10px;
    border: 1px solid rgba(110, 168, 254, 0.1);
    border-radius: 6px;
    background: rgba(4, 9, 16, 0.55);
    font-family: var(--sc-mono);
    font-size: 10px;
    line-height: 16px;
  }

  .preview-line {
    color: var(--sc-faint);
    white-space: nowrap;
  }

  .preview-line .is-dir {
    color: var(--sc-accent-2);
  }

  .preview-caret {
    display: inline-block;
    width: 10px;
    color: var(--sc-faint);
  }

  .preset-card__foot {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    margin-top: auto;
    padding-top: 8px;
    border-top: 1px dashed rgba(110, 168, 254, 0.12);
    color: var(--sc-faint);
    font-size: 9.5px;
  }

  .preset-card__foot em {
    margin-left: auto;
    color: var(--sc-muted);
    font-style: normal;
  }

  .preset-card__foot .is-ok {
    color: var(--sc-add);
  }

  .preset-card__foot .is-error {
    color: var(--sc-error);
  }

  .preset-card--minimal {
    --card-accent: var(--sc-accent-2);
    grid-column: span 1;
  }

  .landing__foot {
    display: flex;
    flex-wrap: wrap;
    gap: 16px;
    margin-top: auto;
    padding-top: 8px;
    color: var(--sc-faint);
    font-size: 10px;
  }
</style>
