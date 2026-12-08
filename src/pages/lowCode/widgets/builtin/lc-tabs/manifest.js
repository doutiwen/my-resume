// 标签页容器：每个标签对应一个具名插槽，只挂载当前标签的子树
import { defineManifest } from '../../../core/manifest';
import { CONTROL, GROUP, SECTION } from '../../../core/constants';

// 引擎要求插槽在 manifest 中静态声明，这里预留 6 个标签位；
// 多余的标签位不渲染，但文档里的内容会保留，不会丢数据。
const TAB_SLOTS = Array.from({ length: 6 }, (_, index) => ({
  name: `tab${index + 1}`,
  title: `标签 ${index + 1}`,
}));

export default defineManifest({
  type: 'LcTabs',
  title: '标签页',
  group: GROUP.LAYOUT,
  container: { slots: TAB_SLOTS },
  propsSchema: [
    {
      section: SECTION.PROPS,
      name: 'tabs',
      label: '标签配置（{ key, title }）',
      control: CONTROL.JSON,
    },
    { section: SECTION.PROPS, name: 'activeKey', label: '默认标签 key', control: CONTROL.INPUT },
    {
      section: SECTION.PROPS,
      name: 'type',
      label: '视觉风格',
      control: CONTROL.SELECT,
      options: [
        { label: '线条', value: 'line' },
        { label: '卡片', value: 'card' },
      ],
    },
  ],
  defaultProps: () => ({
    tabs: [
      { key: 'tab1', title: '标签一' },
      { key: 'tab2', title: '标签二' },
    ],
    activeKey: 'tab1',
    type: 'line',
  }),
  defaultStyle: () => ({ padding: 0, background: '#ffffff', radius: 8 }),
  loader: () => import('./index.vue'),
});
