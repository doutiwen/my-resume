// 表单容器：收集子表单项的值，校验通过后上报 submit
import { defineManifest } from '../../../core/manifest';
import { CONTROL, GROUP, SECTION } from '../../../core/constants';

export default defineManifest({
  type: 'LcForm',
  title: '表单',
  group: GROUP.FORM,
  container: { slots: [{ name: 'default', title: '表单项' }] },
  propsSchema: [
    { section: SECTION.PROPS, name: 'submitText', label: '提交按钮文字', control: CONTROL.INPUT },
    {
      section: SECTION.PROPS,
      name: 'labelWidth',
      label: '标签宽度',
      control: CONTROL.NUMBER,
      min: 40,
      max: 240,
    },
    {
      section: SECTION.PROPS,
      name: 'layout',
      label: '布局',
      control: CONTROL.SELECT,
      options: [
        { label: '垂直', value: 'vertical' },
        { label: '水平', value: 'horizontal' },
      ],
    },
    {
      section: SECTION.PROPS,
      name: 'submitUrl',
      label: '提交接口地址（留空则交给事件动作）',
      control: CONTROL.INPUT,
    },
    {
      section: SECTION.PROPS,
      name: 'method',
      label: '提交方式',
      control: CONTROL.SELECT,
      options: [
        { label: 'POST', value: 'POST' },
        { label: 'GET', value: 'GET' },
      ],
    },
    {
      section: SECTION.PROPS,
      name: 'headers',
      label: '请求头（可选，值支持 {{ }} 插值）',
      control: CONTROL.KEY_VALUE,
      keyPlaceholder: '如 Authorization',
      valuePlaceholder: '如 Bearer {{ state.token }}',
    },
    {
      section: SECTION.PROPS,
      name: 'successText',
      label: '提交成功提示',
      control: CONTROL.INPUT,
    },
  ],
  defaultProps: () => ({
    submitText: '提交',
    labelWidth: 90,
    layout: 'vertical',
    submitUrl: '',
    method: 'POST',
    headers: {},
    successText: '提交成功，我们会尽快联系你',
  }),
  defaultStyle: () => ({ padding: 16, background: '#ffffff', radius: 8 }),
  loader: () => import('./index.vue'),
});
