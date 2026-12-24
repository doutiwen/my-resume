// 多页容器：每个页面一个具名插槽，只渲染当前页面，运行时可切换
import { defineManifest } from '../../../core/manifest';
import { CONTROL, GROUP, SECTION } from '../../../core/constants';

// 引擎要求插槽在 manifest 中静态声明，这里预留 6 个页面位
const PAGE_SLOTS = Array.from({ length: 6 }, (_, index) => ({
  name: `page${index + 1}`,
  title: `页面 ${index + 1}`,
}));

export default defineManifest({
  type: 'LcPages',
  title: '多页容器',
  group: GROUP.LAYOUT,
  container: { slots: PAGE_SLOTS },
  propsSchema: [
    {
      section: SECTION.PROPS,
      name: 'pages',
      label: '页面配置（{ key, title }）',
      control: CONTROL.JSON,
    },
    { section: SECTION.PROPS, name: 'activeKey', label: '当前页面 key', control: CONTROL.INPUT },
    { section: SECTION.PROPS, name: 'showNav', label: '显示页面导航', control: CONTROL.SWITCH },
  ],
  defaultProps: () => ({
    pages: [
      { key: 'page1', title: '首页' },
      { key: 'page2', title: '第二页' },
    ],
    activeKey: 'page1',
    showNav: true,
  }),
  defaultStyle: () => ({ padding: 0, background: 'transparent' }),
  loader: () => import('./index.vue'),
});
