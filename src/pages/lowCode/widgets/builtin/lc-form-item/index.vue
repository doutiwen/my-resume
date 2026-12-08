<template>
  <div class="lc-form-item" :class="[`is-${layout}`, { 'is-error': !!errorMsg }]" :style="rootStyle">
    <label class="lc-form-item__label">
      <span v-if="required" class="lc-form-item__star">*</span>
      <span>{{ label }}</span>
    </label>

    <div class="lc-form-item__control">
      <input
        v-if="control === 'input'"
        class="lc-form-item__input"
        type="text"
        :value="value"
        :placeholder="placeholder"
        @input="onTextInput"
        @blur="validate"
      />
      <input
        v-else-if="control === 'number'"
        class="lc-form-item__input"
        type="number"
        :value="value"
        :placeholder="placeholder"
        @input="onNumberInput"
        @blur="validate"
      />
      <select
        v-else-if="control === 'select'"
        class="lc-form-item__select"
        :value="value"
        @change="onSelectChange"
        @blur="validate"
      >
        <option v-if="placeholder || value === ''" value="">{{ placeholder || '请选择' }}</option>
        <option v-for="option in optionList" :key="option.value" :value="option.value">
          {{ option.label }}
        </option>
      </select>
      <label v-else-if="control === 'switch'" class="lc-form-item__switch">
        <input type="checkbox" :checked="value === true" @change="onSwitchChange" />
        <span>{{ value === true ? '开' : '关' }}</span>
      </label>

      <p v-if="errorMsg" class="lc-form-item__error">{{ errorMsg }}</p>
    </div>
  </div>
</template>

<script setup>
// 单个表单项：值变化上报 change，校验错误在下方展示
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { styleToCss } from '../../../core/style';
import { FORM_CTX } from '../lc-form/context';

let itemSeq = 0;

const props = defineProps({
  node: { type: Object, required: true },
  data: { type: null, default: null },
  ctx: { type: Object, default: null },
  mode: { type: String, default: 'preview' },
  onEvent: { type: Function, default: () => {} },
});

const form = inject(FORM_CTX, null);
const uid = `fi_${(itemSeq += 1)}`;

const name = computed(() => String(props.node.props?.name || 'field'));
const label = computed(() => props.node.props?.label ?? '表单项');
const required = computed(() => props.node.props?.required === true);
const placeholder = computed(() => props.node.props?.placeholder || '');

const control = computed(() => {
  const raw = props.node.props?.control;
  return ['input', 'number', 'select', 'switch'].includes(raw) ? raw : 'input';
});

const optionList = computed(() => {
  const raw = props.node.props?.options;
  if (!Array.isArray(raw)) return [];
  return raw.map((option, index) => {
    if (option && typeof option === 'object') {
      return {
        label: String(option.label ?? option.value ?? index),
        value: String(option.value ?? ''),
      };
    }
    return { label: String(option), value: String(option) };
  });
});

// 在表单内读取表单模型，单独使用时用本地值
const value = ref(form ? (form.model[name.value] ?? '') : '');
const errorMsg = ref('');

const layout = computed(() => (form?.layout?.value === 'horizontal' ? 'horizontal' : 'vertical'));
const labelWidth = computed(() => form?.labelWidth?.value ?? 90);

const rootStyle = computed(() => {
  const base = styleToCss(props.node.style);
  if (layout.value !== 'horizontal') return base;
  return {
    ...base,
    display: 'grid',
    gridTemplateColumns: `${labelWidth.value}px 1fr`,
    columnGap: '10px',
    alignItems: 'start',
  };
});

function validate() {
  const current = value.value;
  const empty = current == null || String(current).trim() === '';
  let message = '';

  if (required.value && empty) {
    message = '此项为必填';
  } else if (!empty) {
    const minLength = Number(props.node.props?.minLength);
    if (Number.isFinite(minLength) && minLength > 0 && String(current).length < minLength) {
      message = `至少输入 ${minLength} 个字符`;
    } else {
      const pattern = props.node.props?.pattern;
      if (pattern) {
        try {
          if (!new RegExp(pattern).test(String(current))) message = '格式不正确';
        } catch {
          // 非法正则忽略，不阻断提交
        }
      }
    }
  }

  errorMsg.value = message;
  return message;
}

const api = {
  uid,
  get name() {
    return name.value;
  },
  validate,
};

onMounted(() => {
  if (!form) return;
  form.register(api);
  form.setValue(name.value, value.value);
});

onBeforeUnmount(() => form?.unregister?.(uid));

watch(name, (next) => {
  form?.setValue?.(next, value.value);
});

function commit(next) {
  value.value = next;
  form?.setValue?.(name.value, next);
  // 已有错误时即时复检，错误提示随输入消失
  if (errorMsg.value) validate();
  props.onEvent('change', { name: name.value, value: next });
}

function onTextInput(event) {
  commit(event.target.value);
}

function onNumberInput(event) {
  const raw = event.target.value;
  commit(raw === '' ? '' : Number(raw));
}

function onSelectChange(event) {
  commit(event.target.value);
}

function onSwitchChange(event) {
  commit(event.target.checked);
}
</script>

<style scoped>
.lc-form-item {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.lc-form-item__label {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-size: 13px;
  color: inherit;
}
.lc-form-item.is-horizontal .lc-form-item__label {
  justify-content: flex-end;
  padding-top: 7px;
  white-space: nowrap;
}
.lc-form-item__star {
  color: #cf1322;
}
.lc-form-item__control {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.lc-form-item__input,
.lc-form-item__select {
  box-sizing: border-box;
  width: 100%;
  padding: 6px 8px;
  border: 1px solid color-mix(in srgb, currentColor 22%, transparent);
  border-radius: 4px;
  background: transparent;
  color: inherit;
  font-size: 13px;
  line-height: 1.4;
  outline: none;
}
.lc-form-item__input:focus,
.lc-form-item__select:focus {
  border-color: #1677ff;
}
.lc-form-item.is-error .lc-form-item__input,
.lc-form-item.is-error .lc-form-item__select {
  border-color: #cf1322;
}
.lc-form-item__switch {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  cursor: pointer;
}
.lc-form-item__error {
  margin: 0;
  font-size: 12px;
  color: #cf1322;
}
</style>
