<template>
  <BoardPanel title="事件流" sub="Event Stream" :padded="false">
    <template #extra>
      <span class="es-live"><i></i>实时接入</span>
    </template>

    <div class="es">
      <TransitionGroup name="es" tag="div" class="es-list scroll-thin">
        <div v-for="e in events" :key="e.id" class="es-item" :class="`is-${e.level}`">
          <span class="es-item__dot"></span>
          <span class="es-item__time">{{ e.time }}</span>
          <span class="es-item__tag">{{ e.tag }}</span>
          <span class="es-item__text" :title="e.text">{{ e.text }}</span>
        </div>
      </TransitionGroup>
    </div>
  </BoardPanel>
</template>

<script setup>
  import { computed } from 'vue';
  import BoardPanel from './BoardPanel.vue';
  import { useIdcStore } from '../store/idcBoard';

  const store = useIdcStore();
  const events = computed(() => store.events);
</script>

<style scoped lang="scss">
  .es-live {
    display: flex;
    align-items: center;
    gap: 5px;
    font-size: 10px;
    color: var(--ds-text-3);

    i {
      width: 5px;
      height: 5px;
      border-radius: 50%;
      background: var(--ds-ok);
      animation: es-pulse 2s ease-in-out infinite;
    }
  }

  // 只有“有新数据接入”这一个含义在动，不做无意义的装饰动画
  @keyframes es-pulse {
    0%,
    100% {
      opacity: 1;
    }
    50% {
      opacity: 0.25;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .es-live i {
      animation: none;
    }
  }

  .es {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }

  .es-list {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 2px 0;
  }

  .es-item {
    display: grid;
    grid-template-columns: 6px 58px 30px 1fr;
    column-gap: 8px;
    align-items: center;
    padding: 5px 12px;
    font-size: 11px;

    &:hover {
      background: var(--ds-surface-2);
    }
  }

  .es-item__dot {
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--ds-text-4);
  }

  .es-item.is-critical .es-item__dot {
    background: var(--ds-danger);
  }
  .es-item.is-warning .es-item__dot {
    background: var(--ds-warn);
  }
  .es-item.is-action .es-item__dot {
    background: var(--ds-brand);
  }

  .es-item__time {
    font-size: 10px;
    color: var(--ds-text-4);
    font-variant-numeric: tabular-nums;
  }

  .es-item__tag {
    font-size: 10px;
    color: var(--ds-text-3);
  }

  .es-item__text {
    color: var(--ds-text-2);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .es-item.is-critical .es-item__text {
    color: var(--ds-text-1);
  }

  // 新事件进入：只做 1 次位移 + 淡入，提示“刚刚发生”
  .es-enter-active {
    transition:
      opacity 0.3s ease,
      transform 0.3s ease;
  }

  .es-enter-from {
    opacity: 0;
    transform: translateY(-6px);
  }

  .es-move {
    transition: transform 0.3s ease;
  }
</style>
