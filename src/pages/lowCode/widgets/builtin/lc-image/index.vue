<template>
  <figure class="lc-image" :style="css">
    <img
      v-if="src && !failed"
      class="lc-image__img"
      :src="src"
      :alt="alt"
      :style="{ objectFit: fit }"
      loading="lazy"
      @error="failed = true"
    />
    <div v-else class="lc-image__placeholder">
      <span class="lc-image__icon">▧</span>
      <span class="lc-image__text">{{ failed ? '图片加载失败' : '在右侧填写图片地址' }}</span>
    </div>
  </figure>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { styleToCss } from '../../../core/style';

const props = defineProps({
  node: { type: Object, required: true },
  data: { type: null, default: null },
  ctx: { type: Object, default: null },
  mode: { type: String, default: 'preview' },
});

const css = computed(() => styleToCss(props.node.style));
const fit = computed(() => {
  const value = props.node.props?.fit;
  return ['cover', 'contain', 'fill'].includes(value) ? value : 'cover';
});

// 编辑态保留原始模板，预览态再做插值
function resolveText(value) {
  const raw = String(value ?? '');
  if (props.mode === 'edit') return raw;
  return props.ctx?.expr ? props.ctx.expr(raw, { data: props.data }) : raw;
}

const src = computed(() => resolveText(props.node.props?.src).trim());
const alt = computed(() => resolveText(props.node.props?.alt));

// 地址变化后重新尝试加载
const failed = ref(false);
watch(src, () => {
  failed.value = false;
});
</script>

<style scoped>
.lc-image {
  box-sizing: border-box;
  display: block;
  margin: 0;
  overflow: hidden;
  min-height: 80px;
}
.lc-image__img {
  display: block;
  width: 100%;
  height: 100%;
}
.lc-image__placeholder {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 100%;
  height: 100%;
  min-height: 80px;
  color: #8c959f;
}
.lc-image__icon {
  font-size: 22px;
  line-height: 1;
}
.lc-image__text {
  font-size: 12px;
}
</style>
