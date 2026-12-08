<template>
  <div class="lc-tabs" :class="`is-${type}`" :style="css">
    <div class="lc-tabs__nav" role="tablist">
      <button
        v-for="tab in tabList"
        :key="tab.key"
        type="button"
        role="tab"
        class="lc-tabs__tab"
        :class="{ 'is-active': tab.key === currentKey }"
        :aria-selected="tab.key === currentKey"
        @click="select(tab)"
      >
        {{ tab.title }}
      </button>
    </div>

    <div class="lc-tabs__body">
      <slot v-if="activeSlotName" :name="activeSlotName" />
      <div v-else class="lc-tabs__empty">
        {{ tabList.length ? '该标签暂无插槽内容' : '暂无标签' }}
      </div>
    </div>
  </div>
</template>

<script setup>
// 标签页：props.tabs 决定标签栏，插槽名按标签下标映射到 tab1 ~ tab6
import { computed, ref, watch } from 'vue';
import { styleToCss } from '../../../core/style';

const SLOT_LIMIT = 6;

const props = defineProps({
  node: { type: Object, required: true },
  data: { type: null, default: null },
  onEvent: { type: Function, default: () => {} },
});

const css = computed(() => styleToCss(props.node.style));
const type = computed(() => (props.node.props?.type === 'card' ? 'card' : 'line'));

const tabList = computed(() => {
  const raw = props.node.props?.tabs;
  if (!Array.isArray(raw)) return [];
  return raw
    .map((tab, index) => {
      if (tab && typeof tab === 'object') {
        const key = String(tab.key ?? `tab${index + 1}`);
        return { key, title: String(tab.title ?? key) };
      }
      return { key: String(tab), title: String(tab) };
    })
    .filter((tab) => tab.key);
});

// 点击产生的运行时选择；默认值来自 props.activeKey
const selected = ref('');
watch(
  () => props.node.props?.activeKey,
  (key) => {
    if (key) selected.value = String(key);
  },
  { immediate: true },
);

// 选中值无效时回落到第一个标签
const currentKey = computed(() => {
  const list = tabList.value;
  if (!list.length) return '';
  if (list.some((tab) => tab.key === selected.value)) return selected.value;
  const fallback = props.node.props?.activeKey;
  if (fallback && list.some((tab) => tab.key === String(fallback))) return String(fallback);
  return list[0].key;
});

const activeIndex = computed(() => tabList.value.findIndex((tab) => tab.key === currentKey.value));

// 只渲染当前标签的插槽；超出预留位时提示无插槽
const activeSlotName = computed(() => {
  const index = activeIndex.value;
  return index >= 0 && index < SLOT_LIMIT ? `tab${index + 1}` : '';
});

function select(tab) {
  if (!tab || tab.key === currentKey.value) return;
  selected.value = tab.key;
  props.onEvent('tab-change', tab.key);
}
</script>

<style scoped>
.lc-tabs {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.lc-tabs__nav {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  border-bottom: 1px solid color-mix(in srgb, currentColor 12%, transparent);
}
.lc-tabs__tab {
  padding: 7px 12px;
  border: none;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: inherit;
  font-size: 13px;
  line-height: 1.4;
  cursor: pointer;
  opacity: 0.7;
}
.lc-tabs__tab:hover {
  opacity: 1;
}
.lc-tabs__tab.is-active {
  border-bottom-color: #1677ff;
  color: #1677ff;
  opacity: 1;
}
.lc-tabs__body {
  flex: 1;
  min-height: 0;
  padding: 12px 2px 2px;
}
.lc-tabs__empty {
  padding: 16px 0;
  text-align: center;
  font-size: 12px;
  opacity: 0.55;
}

/* 卡片风格：标签本身带边框，选中项与内容区连成一体 */
.lc-tabs.is-card .lc-tabs__nav {
  gap: 2px;
  padding: 0 0 0 2px;
}
.lc-tabs.is-card .lc-tabs__tab {
  border: 1px solid color-mix(in srgb, currentColor 16%, transparent);
  border-bottom: none;
  border-radius: 6px 6px 0 0;
  background: color-mix(in srgb, currentColor 4%, transparent);
}
.lc-tabs.is-card .lc-tabs__tab.is-active {
  background: transparent;
  border-bottom: 1px solid transparent;
}
</style>
