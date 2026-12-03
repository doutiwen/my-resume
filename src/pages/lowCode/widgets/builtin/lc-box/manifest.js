// 通用容器：用于验证插槽嵌套与拖拽落点
import { defineManifest } from '../../../core/manifest';
import { GROUP } from '../../../core/constants';

export default defineManifest({
  type: 'LcBox',
  title: '容器',
  group: GROUP.LAYOUT,
  container: { slots: [{ name: 'default', title: '内容' }] },
  propsSchema: [],
  defaultProps: () => ({}),
  defaultStyle: () => ({ padding: 16, background: '#fafafa', radius: 8 }),
  loader: () => import('./index.vue'),
});
