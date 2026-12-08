<template>
  <form class="lc-form" :class="`is-${layout}`" :style="css" @submit.prevent="submit">
    <div class="lc-form__body">
      <slot />
    </div>
    <div class="lc-form__footer">
      <button type="submit" class="lc-form__submit">{{ submitText }}</button>
    </div>
  </form>
</template>

<script setup>
// 表单容器：维护表单模型，子项通过 FORM_CTX 注册；校验通过才上报 submit
import { computed, provide, reactive } from 'vue';
import { styleToCss } from '../../../core/style';
import { FORM_CTX } from './context';

const props = defineProps({
  node: { type: Object, required: true },
  data: { type: null, default: null },
  ctx: { type: Object, default: null },
  mode: { type: String, default: 'preview' },
  onEvent: { type: Function, default: () => {} },
});

const css = computed(() => styleToCss(props.node.style));

const submitText = computed(() => props.node.props?.submitText || '提交');
const layout = computed(() =>
  props.node.props?.layout === 'horizontal' ? 'horizontal' : 'vertical',
);
const labelWidth = computed(() => {
  const width = Number(props.node.props?.labelWidth);
  return Number.isFinite(width) && width > 0 ? width : 90;
});

// 表单值模型：key 为表单项的 name
const model = reactive({});
const items = new Map();

provide(FORM_CTX, {
  model,
  layout,
  labelWidth,
  register(item) {
    if (item?.uid) items.set(item.uid, item);
  },
  unregister(uid) {
    items.delete(uid);
  },
  setValue(name, value) {
    if (!name) return;
    model[name] = value;
  },
  getValue(name) {
    return name ? model[name] : undefined;
  },
});

// 先校验全部子项，全部通过才上报表单值
function submit() {
  let valid = true;
  for (const item of items.values()) {
    if (item.validate()) valid = false;
  }
  if (!valid) return;
  props.onEvent('submit', { values: { ...model } });
}
</script>

<style scoped>
.lc-form {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 16px;
}
.lc-form__body {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.lc-form__footer {
  display: flex;
}
.lc-form__submit {
  padding: 7px 18px;
  border: 1px solid transparent;
  border-radius: 6px;
  background: #1677ff;
  color: #ffffff;
  font-size: 13px;
  line-height: 1.4;
  cursor: pointer;
  transition: opacity 0.15s ease;
}
.lc-form__submit:hover {
  opacity: 0.86;
}
</style>
