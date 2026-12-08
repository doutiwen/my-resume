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
  ],
  defaultProps: () => ({ submitText: '提交', labelWidth: 90, layout: 'vertical' }),
  defaultStyle: () => ({ padding: 16, background: '#ffffff', radius: 8 }),
  loader: () => import('./index.vue'),
});
