// 数据表格：列配置 + 纯前端分页，不引入第三方表格库
import { defineManifest } from '../../../core/manifest';
import { CONTROL, GROUP, SECTION } from '../../../core/constants';

export default defineManifest({
  type: 'LcDataTable',
  title: '数据表格',
  group: GROUP.DISPLAY,
  propsSchema: [
    {
      section: SECTION.PROPS,
      name: 'columns',
      label: '列配置（{ key, title, width, align }）',
      control: CONTROL.JSON,
    },
    {
      section: SECTION.PROPS,
      name: 'pageSize',
      label: '每页条数（0 表示不分页）',
      control: CONTROL.NUMBER,
      min: 0,
      max: 100,
    },
    { section: SECTION.PROPS, name: 'zebra', label: '斑马纹', control: CONTROL.SWITCH },
    { section: SECTION.PROPS, name: 'bordered', label: '显示边框', control: CONTROL.SWITCH },
    { section: SECTION.PROPS, name: 'compact', label: '紧凑模式', control: CONTROL.SWITCH },
  ],
  defaultProps: () => ({
    columns: [
      { key: 'name', title: '名称' },
      { key: 'value', title: '值' },
    ],
    pageSize: 0,
    zebra: true,
    bordered: true,
    compact: false,
  }),
  defaultStyle: () => ({ padding: 8, background: '#ffffff', radius: 8, fontSize: 13 }),
  loader: () => import('./index.vue'),
});
