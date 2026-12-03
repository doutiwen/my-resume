// 数据视图：展示数据源解析结果，含加载与错误态
import { defineManifest } from '../../../core/manifest';
import { CONTROL, GROUP, SECTION } from '../../../core/constants';

export default defineManifest({
  type: 'LcDataView',
  title: '数据视图',
  group: GROUP.DISPLAY,
  propsSchema: [
    { section: SECTION.PROPS, name: 'title', label: '标题', control: CONTROL.INPUT },
    {
      section: SECTION.PROPS,
      name: 'maxLines',
      label: '最多展示行数',
      control: CONTROL.NUMBER,
      min: 3,
      max: 40,
    },
  ],
  defaultProps: () => ({ title: '数据视图', maxLines: 12 }),
  defaultStyle: () => ({
    padding: 12,
    background: '#0f172a',
    color: '#e2e8f0',
    radius: 8,
    fontSize: 12,
  }),
  loader: () => import('./index.vue'),
});
