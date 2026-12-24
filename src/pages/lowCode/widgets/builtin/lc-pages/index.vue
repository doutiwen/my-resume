<template>
  <section class="lc-pages" :style="css">
    <!-- 编辑态的页面切换由编辑器页面条负责，避免和文档状态打架 -->
    <nav v-if="showNav && mode !== 'edit' && pages.length > 1" class="lc-pages__nav">
      <button
        v-for="page in pages"
        :key="page.key"
        type="button"
        class="lc-pages__tab"
        :class="{ 'is-active': page.key === currentKey }"
        @click="select(page.key)"
      >
        {{ page.title }}
      </button>
    </nav>

    <div class="lc-pages__body" :data-lc-slot="currentKey">
      <slot v-if="currentKey" :name="currentKey" />
      <div v-if="!currentKey" class="lc-pages__empty">多页容器还没有配置页面</div>
      <div v-else-if="mode === 'edit' && !activeChildren" class="lc-pages__empty">
        这个页面还没有内容，从左侧拖入组件
      </div>
    </div>
  </section>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { styleToCss } from '../../../core/style';

const props = defineProps({
  node: { type: Object, required: true },
  mode: { type: String, default: 'preview' },
});

const css = computed(() => styleToCss(props.node.style));
const showNav = computed(() => props.node.props?.showNav !== false);

const pages = computed(() => {
  const raw = props.node.props?.pages;
  if (!Array.isArray(raw)) return [];
  return raw
    .map((page, index) => {
      if (page && typeof page === 'object') {
        const key = String(page.key || `page${index + 1}`);
        return { key, title: String(page.title || page.key || `页面 ${index + 1}`) };
      }
      return { key: String(page), title: String(page) };
    })
    .filter((page) => /^page[1-6]$/.test(page.key));
});

// 文档里的 activeKey 是唯一来源；运行时点击导航只改本地状态
const localKey = ref('');
watch(
  () => props.node.props?.activeKey,
  (key) => {
    if (key) localKey.value = String(key);
  },
  { immediate: true },
);

const currentKey = computed(() => {
  const list = pages.value;
  if (!list.length) return '';
  if (list.some((page) => page.key === localKey.value)) return localKey.value;
  return list[0].key;
});

// 直接读文档里的子节点数量，避免在渲染外调用插槽函数
const activeChildren = computed(() => {
  const key = currentKey.value;
  return key ? (props.node.slots?.[key] || []).length : 0;
});

function select(key) {
  localKey.value = key;
}
</script>

<style scoped>
.lc-pages {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.lc-pages__nav {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding-bottom: 10px;
  border-bottom: 1px solid rgba(31, 35, 40, 0.12);
}
.lc-pages__tab {
  padding: 6px 14px;
  border: 1px solid #d0d7de;
  border-radius: 999px;
  background: #fff;
  color: #57606a;
  font-size: 13px;
  cursor: pointer;
  transition: border-color 0.15s ease, background 0.15s ease;
}
.lc-pages__tab:hover {
  border-color: #1677ff;
  color: #1677ff;
}
.lc-pages__tab.is-active {
  border-color: #1677ff;
  background: #1677ff;
  color: #fff;
}
.lc-pages__body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.lc-pages__empty {
  padding: 24px;
  border: 1px dashed #d0d7de;
  border-radius: 8px;
  color: #8c959f;
  font-size: 13px;
  text-align: center;
}
</style>
