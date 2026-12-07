<template>
  <Teleport to="body">
    <Transition name="drawer">
      <div v-if="open" class="drawer-mask" @click.self="$emit('close')">
        <aside class="drawer">
          <header class="drawer__head">
            <div>
              <h3>{{ title }}</h3>
              <p v-if="subtitle">{{ subtitle }}</p>
            </div>
            <button class="drawer__close" @click="$emit('close')">×</button>
          </header>
          <div class="drawer__body">
            <slot />
          </div>
        </aside>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
  import { onBeforeUnmount, onMounted } from 'vue';

  const props = defineProps({
    open: { type: Boolean, default: false },
    title: { type: String, default: '' },
    subtitle: { type: String, default: '' },
  });

  const emit = defineEmits(['close']);

  // ESC 关闭抽屉
  function onKeydown(event) {
    if (event.key === 'Escape') emit('close');
  }

  onMounted(() => window.addEventListener('keydown', onKeydown));
  onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown));
</script>

<style scoped>
  .drawer-mask {
    position: fixed;
    inset: 0;
    z-index: 600;
    display: flex;
    justify-content: flex-end;
    background: rgba(2, 6, 12, 0.56);
    backdrop-filter: blur(2px);
  }

  .drawer {
    display: flex;
    flex-direction: column;
    width: min(620px, 92vw);
    height: 100%;
    border-left: 1px solid var(--sc-line);
    background: #0a1422;
    color: var(--sc-text);
    box-shadow: -20px 0 60px rgba(0, 0, 0, 0.45);
  }

  .drawer__head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 12px;
    padding: 16px 18px;
    border-bottom: 1px solid var(--sc-line);
  }

  .drawer__head h3 {
    margin: 0;
    font-size: 15px;
  }

  .drawer__head p {
    margin: 4px 0 0;
    color: var(--sc-faint);
    font-size: 11px;
  }

  .drawer__close {
    width: 26px;
    height: 26px;
    border: 1px solid var(--sc-line);
    border-radius: 6px;
    background: transparent;
    color: var(--sc-muted);
    font-size: 16px;
    line-height: 1;
    cursor: pointer;
  }

  .drawer__close:hover {
    color: var(--sc-text);
    border-color: var(--sc-line-strong);
  }

  .drawer__body {
    flex: 1;
    overflow: auto;
    padding: 16px 18px 28px;
  }

  .drawer-enter-active,
  .drawer-leave-active {
    transition: opacity 0.22s ease;
  }

  .drawer-enter-active .drawer,
  .drawer-leave-active .drawer {
    transition: transform 0.26s ease;
  }

  .drawer-enter-from,
  .drawer-leave-to {
    opacity: 0;
  }

  .drawer-enter-from .drawer,
  .drawer-leave-to .drawer {
    transform: translateX(100%);
  }
</style>
