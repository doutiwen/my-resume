// 页面根容器：唯一允许作为文档根的组件
import { defineManifest } from '../../../core/manifest';
import { CONTROL, GROUP, SECTION } from '../../../core/constants';

export default defineManifest({
  type: 'LcPage',
  title: '页面',
  group: GROUP.LAYOUT,
  root: true, // 不在组件库中作为可拖拽项展示
  container: { slots: [{ name: 'default', title: '页面内容' }] },
  propsSchema: [
    { section: SECTION.PROPS, name: 'title', label: '页面标题', control: CONTROL.INPUT },
  ],
  defaultProps: () => ({ title: '页面' }),
  defaultStyle: () => ({ padding: 24, background: '#ffffff', radius: 12 }),
  loader: () => import('./index.vue'),
});
