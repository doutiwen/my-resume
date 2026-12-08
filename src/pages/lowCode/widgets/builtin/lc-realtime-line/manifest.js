// 实时折线：固定窗口滚动，支持轮询与消息追加，SVG 自绘
import { defineManifest } from '../../../core/manifest';
import { CONTROL, GROUP, SECTION } from '../../../core/constants';

export default defineManifest({
  type: 'LcRealtimeLine',
  title: '实时折线',
  group: GROUP.CHART,
  propsSchema: [
    {
      section: SECTION.PROPS,
      name: 'windowSize',
      label: '窗口长度',
      control: CONTROL.NUMBER,
      min: 2,
      max: 200,
    },
    {
      section: SECTION.PROPS,
      name: 'interval',
      label: '轮询间隔（毫秒）',
      control: CONTROL.NUMBER,
      min: 200,
      max: 60000,
      step: 500,
    },
    { section: SECTION.PROPS, name: 'url', label: '轮询接口地址（可留空）', control: CONTROL.INPUT },
    {
      section: SECTION.PROPS,
      name: 'channel',
      label: '消息通道（如 page:metric）',
      control: CONTROL.INPUT,
    },
    {
      section: SECTION.PROPS,
      name: 'valueField',
      label: '取值字段（接口结果中的路径）',
      control: CONTROL.INPUT,
    },
  ],
  // channel 是组件内部订阅的消息通道，声明后静态分析不会把它当成无人接收的死通道
  analysis: { channels: [{ prop: 'channel', mode: 'subscribe' }] },
  defaultProps: () => ({
    windowSize: 30,
    interval: 2000,
    url: '',
    channel: '',
    valueField: 'value',
  }),
  defaultStyle: () => ({
    padding: 10,
    background: '#0f172a',
    color: '#e2e8f0',
    radius: 8,
    height: 160,
  }),
  loader: () => import('./index.vue'),
});
