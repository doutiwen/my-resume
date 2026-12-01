<template>
  <div class="legend-item">
    <span class="legend-swatch" :style="swatchStyle">
      <img v-if="entry.imageUrl" :src="entry.imageUrl" alt="" />
    </span>
    <span class="legend-label" :title="entry.label">{{ entry.label }}</span>
    <span v-if="entry.count !== undefined && entry.count !== null" class="legend-count">
      {{ entry.count }}
    </span>
  </div>
</template>

<script setup>
  import { computed } from 'vue';

  defineOptions({ name: 'com-widgets-legend-item' });

  const props = defineProps({
    /** 单个图例项：{ label, color?, imageUrl?, shape?, count? } */
    entry: { type: Object, default: () => ({}) },
  });

  /** 色块既支持纯色，也支持图片符号（点状要素常见） */
  const swatchStyle = computed(() => {
    const entry = props.entry ?? {};
    return {
      borderRadius: entry.shape === 'circle' ? '50%' : '2px',
      backgroundColor: entry.imageUrl ? 'transparent' : entry.color || '#cbd5e1',
    };
  });
</script>

<style scoped>
  .legend-item {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 3px 0;
    font-size: 12px;
    line-height: 18px;
    color: #334155;
  }

  .legend-swatch {
    flex: 0 0 auto;
    width: 14px;
    height: 14px;
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    border: 1px solid rgba(15, 23, 42, 0.12);
  }

  .legend-swatch img {
    width: 100%;
    height: 100%;
    object-fit: contain;
  }

  .legend-label {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .legend-count {
    flex: 0 0 auto;
    color: #94a3b8;
    font-variant-numeric: tabular-nums;
  }
</style>
