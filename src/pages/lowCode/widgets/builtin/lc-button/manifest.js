// 按钮组件：点击通过 onEvent 上报，动作由内核解析
import { defineManifest } from '../../../core/manifest';
import { CONTROL, GROUP, SECTION } from '../../../core/constants';

export default defineManifest({
  type: 'LcButton',
  title: '按钮',
  group: GROUP.BASE,
  propsSchema: [
    { section: SECTION.PROPS, name: 'text', label: '按钮文字', control: CONTROL.INPUT },
    {
      section: SECTION.PROPS,
      name: 'variant',
      label: '按钮风格',
      control: CONTROL.SELECT,
      options: [
        { label: '主要', value: 'primary' },
        { label: '次要', value: 'default' },
        { label: '文字', value: 'text' },
      ],
    },
  ],
  defaultProps: () => ({ text: '按钮', variant: 'primary' }),
  defaultStyle: () => ({}),
  loader: () => import('./index.vue'),
});
