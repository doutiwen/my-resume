// JSON 视图：把对象 / 数组渲染成可折叠的只读树
import { defineManifest } from '../../../core/manifest';
import { CONTROL, GROUP, SECTION } from '../../../core/constants';

export default defineManifest({
  type: 'LcJsonView',
  title: 'JSON 视图',
  group: GROUP.DISPLAY,
  propsSchema: [
    {
      section: SECTION.PROPS,
      name: 'defaultDepth',
      label: '默认展开层数',
      control: CONTROL.NUMBER,
      min: 0,
      max: 10,
    },
    { section: SECTION.PROPS, name: 'showCopy', label: '显示复制按钮', control: CONTROL.SWITCH },
    {
      section: SECTION.PROPS,
      name: 'theme',
      label: '底色',
      control: CONTROL.SELECT,
      options: [
        { label: '浅色', value: 'light' },
        { label: '深色', value: 'dark' },
      ],
    },
  ],
  defaultProps: () => ({ defaultDepth: 2, showCopy: true, theme: 'light' }),
  defaultStyle: () => ({ padding: 10, radius: 8, fontSize: 12 }),
  loader: () => import('./index.vue'),
});
