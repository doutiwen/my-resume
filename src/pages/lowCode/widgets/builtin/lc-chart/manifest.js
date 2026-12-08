// 轻量图表：SVG 自绘折线 / 柱状 / 饼图，不引入图表库
import { defineManifest } from '../../../core/manifest';
import { CONTROL, GROUP, SECTION } from '../../../core/constants';

export default defineManifest({
  type: 'LcChart',
  title: '图表',
  group: GROUP.CHART,
  propsSchema: [
    {
      section: SECTION.PROPS,
      name: 'chartType',
      label: '图表类型',
      control: CONTROL.SELECT,
      options: [
        { label: '折线图', value: 'line' },
        { label: '柱状图', value: 'bar' },
        { label: '饼图', value: 'pie' },
      ],
    },
    { section: SECTION.PROPS, name: 'showLegend', label: '显示图例', control: CONTROL.SWITCH },
    { section: SECTION.PROPS, name: 'showValue', label: '显示数值', control: CONTROL.SWITCH },
    {
      section: SECTION.PROPS,
      name: 'palette',
      label: '色板（颜色数组，可留空）',
      control: CONTROL.JSON,
    },
  ],
  defaultProps: () => ({ chartType: 'bar', showLegend: true, showValue: false, palette: [] }),
  defaultStyle: () => ({ padding: 12, background: '#ffffff', radius: 8, height: 260 }),
  loader: () => import('./index.vue'),
});
