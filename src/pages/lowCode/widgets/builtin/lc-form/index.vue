<template>
  <form class="lc-form" :class="`is-${layout}`" :style="css" @submit.prevent="submit">
    <div class="lc-form__body">
      <slot />
    </div>

    <p v-if="mode === 'edit' && endpoint" class="lc-form__hint">
      编辑态不会真正提交，切到预览可测试接口
    </p>
    <p v-else-if="status !== 'idle'" class="lc-form__status" :class="`is-${status}`">
      {{ statusText }}
    </p>

    <div class="lc-form__footer">
      <button type="submit" class="lc-form__submit" :disabled="status === 'loading'">
        {{ status === 'loading' ? '提交中…' : submitText }}
      </button>
    </div>
  </form>
</template>

<script setup>
// 表单容器：维护表单模型，子项通过 FORM_CTX 注册；填写接口后由表单自己提交
import { computed, provide, reactive, ref } from 'vue';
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

// 接口地址支持 {{ }} 插值；留空时保持"事件动作驱动"的旧行为
const endpoint = computed(() => {
  const raw = String(props.node.props?.submitUrl || '').trim();
  if (!raw) return '';
  return props.mode === 'preview' && props.ctx?.expr
    ? String(props.ctx.expr(raw, {}) || '')
    : raw;
});
const method = computed(() => (props.node.props?.method === 'GET' ? 'GET' : 'POST'));

// 请求头：与数据源同一套规则，值支持 {{ }} 插值；编辑态保留原文
const headers = computed(() => {
  const raw = props.node.props?.headers;
  if (!raw || typeof raw !== 'object') return {};
  const out = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!key) continue;
    out[key] =
      props.mode === 'preview' && props.ctx?.expr
        ? String(props.ctx.expr(String(value ?? ''), {}) ?? '')
        : value;
  }
  return out;
});
const successText = computed(
  () => props.node.props?.successText || '提交成功，我们会尽快联系你',
);

const status = ref('idle');
const message = ref('');
const statusText = computed(() =>
  status.value === 'loading' ? '正在提交…' : message.value,
);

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

async function submit() {
  let valid = true;
  for (const item of items.values()) {
    if (item.validate()) valid = false;
  }
  if (!valid) {
    status.value = 'idle';
    message.value = '';
    return;
  }

  const values = { ...model };

  // 没填接口时交给事件动作，保持可组合性
  if (!endpoint.value) {
    props.onEvent('submit', { values });
    return;
  }

  // 编辑态只做校验，不发真实请求
  if (props.mode !== 'preview') return;

  status.value = 'loading';
  message.value = '';

  try {
    const request = props.ctx?.request;
    if (typeof request !== 'function') throw new Error('当前环境没有请求能力');
    const headerEntries = Object.entries(headers.value);
    await request({
      url: endpoint.value,
      method: method.value,
      ...(method.value === 'GET' ? { params: values } : { body: values }),
      ...(headerEntries.length ? { headers: headers.value } : {}),
    });
    status.value = 'success';
    message.value = successText.value;
  } catch (error) {
    status.value = 'error';
    message.value = error?.message || '提交失败，请稍后重试';
  }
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
.lc-form__hint {
  margin: 0;
  font-size: 12px;
  color: #8c959f;
}
.lc-form__status {
  margin: 0;
  padding: 8px 10px;
  border-radius: 6px;
  font-size: 13px;
  line-height: 1.6;
}
.lc-form__status.is-loading {
  background: #f2f6ff;
  color: #1677ff;
}
.lc-form__status.is-success {
  background: #f2fbf5;
  color: #1a7f37;
}
.lc-form__status.is-error {
  background: #fff5f4;
  color: #cf1322;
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
.lc-form__submit:hover:not(:disabled) {
  opacity: 0.86;
}
.lc-form__submit:disabled {
  opacity: 0.6;
  cursor: not-allowed;
}
</style>
