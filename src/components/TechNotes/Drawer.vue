<template>
  <Teleport to="body">
    <Transition name="tech" appear>
      <div class="tech-overlay" @click.self="emit('close')">
        <aside
          ref="panelRef"
          class="tech-panel"
          role="dialog"
          aria-modal="true"
          :aria-label="`${note.title} 技术档案`"
        >
          <header class="tech-head">
            <div class="tech-head__copy">
              <span class="tech-eyebrow">TECH NOTES</span>
              <div class="tech-title-row">
                <h2 class="tech-title">{{ note.title }}</h2>
                <span class="tech-kind">{{ note.kind }}</span>
              </div>
            </div>
            <div class="tech-head__actions">
              <span class="tech-hint">ESC</span>
              <button
                ref="closeRef"
                class="tech-close"
                type="button"
                aria-label="关闭技术档案"
                @click="emit('close')"
              >
                ×
              </button>
            </div>
          </header>

          <div class="tech-body">
            <el-scrollbar class="tech-scroll" height="100%">
              <div class="tech-body__inner">
                <section class="tech-section tech-section--intro">
                  <h3>整体思路</h3>
                  <p class="tech-pitch">{{ note.pitch }}</p>
                </section>

                <section v-if="note.walkthrough?.length" class="tech-section">
                  <h3>演示路线</h3>
                  <ol class="tech-walkthrough">
                    <li v-for="(step, index) in note.walkthrough" :key="index">{{ step }}</li>
                  </ol>
                </section>

                <section class="tech-section">
                  <h3>技术亮点</h3>
                  <ol class="tech-highlights">
                    <li v-for="(item, index) in note.highlights" :key="item.title">
                      <span class="tech-index">{{ String(index + 1).padStart(2, '0') }}</span>
                      <div class="tech-highlight__copy">
                        <strong>{{ item.title }}</strong>
                        <p>{{ item.detail }}</p>
                      </div>
                    </li>
                  </ol>
                </section>

                <section v-if="note.metrics?.length" class="tech-section">
                  <h3>指标</h3>
                  <div class="tech-chips">
                    <span v-for="metric in note.metrics" :key="metric">{{ metric }}</span>
                  </div>
                </section>

                <section v-if="note.boundary" class="tech-section">
                  <h3>边界与取舍</h3>
                  <p class="tech-boundary">{{ note.boundary }}</p>
                </section>

                <p class="tech-foot">指标来自各项目 README 与本地实测。</p>
              </div>
            </el-scrollbar>
          </div>
        </aside>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
  import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
  import { getTechNote } from '@/data/techNotes.js';

  const props = defineProps({
    path: { type: String, default: '/home' },
  });
  const emit = defineEmits(['close']);

  const note = computed(() => getTechNote(props.path));
  const panelRef = ref(null);
  const closeRef = ref(null);
  let previousOverflow = '';

  function onKeydown(event) {
    if (event.key === 'Escape') {
      emit('close');
      return;
    }
    if (event.key !== 'Tab') return;

    // 简单焦点陷阱：面板里只有关闭按钮可聚焦，Tab 不跑到背后的页面
    const focusables = panelRef.value?.querySelectorAll(
      'button, a[href], [tabindex]:not([tabindex="-1"])'
    );
    if (!focusables?.length) return;

    const first = focusables[0];
    const last = focusables[focusables.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  onMounted(async () => {
    previousOverflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeydown);
    await nextTick();
    closeRef.value?.focus();
  });

  onBeforeUnmount(() => {
    document.documentElement.style.overflow = previousOverflow;
    window.removeEventListener('keydown', onKeydown);
  });
</script>

<style lang="scss" scoped>
  .tech-overlay {
    position: fixed;
    inset: 0;
    z-index: 3000;
    display: flex;
    justify-content: flex-end;
    background: rgba(2, 4, 10, 0.55);
    backdrop-filter: blur(3px);
  }

  .tech-panel {
    display: flex;
    flex-direction: column;
    width: min(600px, 100vw);
    height: 100%;
    color: #e8eefc;
    background: rgba(10, 18, 32, 0.96);
    border-left: 1px solid rgba(110, 165, 235, 0.25);
    box-shadow: -20px 0 60px rgba(0, 0, 0, 0.45);
    font-family: inherit;
  }

  .tech-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
    padding: 28px 28px 20px;
    border-bottom: 1px solid rgba(110, 155, 220, 0.2);
  }

  .tech-head__copy {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .tech-eyebrow {
    font-size: 11px;
    letter-spacing: 2px;
    color: rgba(127, 192, 255, 0.65);
  }

  .tech-title-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }

  .tech-title {
    margin: 0;
    font-size: 26px;
    font-weight: 600;
    line-height: 1.3;
    color: #f4f8ff;
  }

  .tech-kind {
    padding: 3px 10px;
    font-size: 11px;
    letter-spacing: 1px;
    color: rgba(150, 195, 245, 0.85);
    background: rgba(45, 80, 130, 0.35);
    border: 1px solid rgba(110, 165, 235, 0.28);
    border-radius: 10px;
  }

  .tech-head__actions {
    display: flex;
    align-items: center;
    gap: 10px;
    flex: 0 0 auto;
  }

  .tech-hint {
    font-size: 11px;
    letter-spacing: 1px;
    color: rgba(150, 175, 210, 0.45);
  }

  .tech-close {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    padding: 0;
    font-size: 22px;
    line-height: 1;
    color: rgba(200, 220, 250, 0.75);
    background: transparent;
    border: 1px solid rgba(110, 155, 220, 0.28);
    border-radius: 50%;
    cursor: pointer;
    transition: color 0.2s ease, border-color 0.2s ease, background 0.2s ease;

    &:hover {
      color: #fff;
      border-color: rgba(130, 190, 255, 0.6);
      background: rgba(30, 52, 86, 0.7);
    }
  }

  .tech-body {
    flex: 1;
    min-height: 0;
    overflow: hidden;
  }

  .tech-scroll {
    height: 100%;
  }

  .tech-scroll :deep(.el-scrollbar__wrap) {
    overscroll-behavior: contain;
  }

  .tech-scroll :deep(.el-scrollbar__thumb) {
    background: rgba(127, 192, 255, 0.3);
  }

  .tech-scroll :deep(.el-scrollbar__thumb:hover) {
    background: rgba(127, 192, 255, 0.5);
  }

  .tech-body__inner {
    padding: 24px 28px 40px;
  }

  .tech-pitch {
    margin: 0;
    font-size: 15px;
    line-height: 1.85;
    color: rgba(200, 218, 242, 0.85);
  }

  .tech-walkthrough {
    display: flex;
    flex-direction: column;
    gap: 8px;
    margin: 0;
    padding-left: 20px;
    font-size: 14px;
    line-height: 1.75;
    color: rgba(200, 218, 242, 0.82);
  }

  .tech-walkthrough li::marker {
    color: rgba(127, 192, 255, 0.65);
  }

  .tech-boundary {
    margin: 0;
    padding: 12px 14px;
    border-left: 2px solid rgba(255, 154, 106, 0.55);
    border-radius: 0 8px 8px 0;
    background: rgba(255, 154, 106, 0.06);
    font-size: 13px;
    line-height: 1.8;
    color: rgba(220, 232, 252, 0.78);
  }

  .tech-section {
    margin-top: 28px;

    h3 {
      margin: 0 0 12px;
      font-size: 12px;
      font-weight: 500;
      letter-spacing: 2px;
      color: rgba(127, 192, 255, 0.65);
    }
  }

  .tech-section--intro {
    margin-top: 0;
  }

  .tech-highlights {
    display: grid;
    gap: 12px;
    margin: 0;
    padding: 0;
    list-style: none;

    li {
      display: flex;
      gap: 12px;
      padding: 14px;
      background: rgba(20, 32, 54, 0.5);
      border: 1px solid rgba(110, 155, 220, 0.18);
      border-radius: 10px;
    }
  }

  .tech-index {
    flex: 0 0 auto;
    padding-top: 2px;
    font-family: var(--font-mono, ui-monospace, 'SF Mono', Menlo, Consolas, monospace);
    font-size: 12px;
    color: #7fc0ff;
  }

  .tech-highlight__copy {
    min-width: 0;

    strong {
      display: block;
      margin-bottom: 6px;
      font-size: 15px;
      font-weight: 600;
      color: #f4f8ff;
    }

    p {
      margin: 0;
      font-size: 14px;
      line-height: 1.75;
      color: rgba(180, 205, 240, 0.72);
    }
  }

  .tech-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;

    span {
      padding: 5px 12px;
      font-size: 13px;
      color: rgba(190, 214, 245, 0.85);
      background: rgba(35, 62, 100, 0.45);
      border: 1px solid rgba(100, 150, 215, 0.22);
      border-radius: 999px;
    }
  }

  .tech-foot {
    margin: 32px 0 0;
    padding-top: 16px;
    font-size: 12px;
    line-height: 1.8;
    color: rgba(150, 175, 210, 0.5);
    border-top: 1px solid rgba(110, 155, 220, 0.16);
  }

  .tech-enter-active,
  .tech-leave-active {
    transition: opacity 0.22s ease;
  }

  .tech-enter-from,
  .tech-leave-to {
    opacity: 0;
  }

  .tech-enter-active .tech-panel,
  .tech-leave-active .tech-panel {
    transition: transform 0.3s cubic-bezier(0.22, 1, 0.36, 1);
  }

  .tech-enter-from .tech-panel,
  .tech-leave-to .tech-panel {
    transform: translateX(100%);
  }

  @media (max-width: 720px) {
    .tech-overlay {
      align-items: flex-end;
      justify-content: center;
    }

    .tech-panel {
      width: 100%;
      height: auto;
      max-height: 88vh;
      border-top: 1px solid rgba(110, 165, 235, 0.25);
      border-left: none;
      border-radius: 16px 16px 0 0;
      box-shadow: 0 -20px 60px rgba(0, 0, 0, 0.45);
    }

    .tech-head {
      padding: 20px 20px 16px;
    }

    .tech-title {
      font-size: 22px;
    }

    .tech-body__inner {
      padding: 18px 20px calc(28px + env(safe-area-inset-bottom));
    }

    .tech-pitch {
      font-size: 14px;
    }

    .tech-section h3 {
      font-size: 11px;
    }

    .tech-highlight__copy strong {
      font-size: 14px;
    }

    .tech-highlight__copy p {
      font-size: 13px;
    }

    .tech-chips span {
      font-size: 12px;
    }

    .tech-enter-from .tech-panel,
    .tech-leave-to .tech-panel {
      transform: translateY(100%);
    }
  }

  @media print {
    .tech-overlay {
      display: none;
    }
  }
</style>
