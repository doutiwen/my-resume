// 弹层：visible 决定预览/运行态是否出现，开关都通过事件 + setProps 完成
import { defineManifest } from '../../../core/manifest';
import { CONTROL, GROUP, SECTION } from '../../../core/constants';

export default defineManifest({
  type: 'LcDialog',
  title: '弹层',
  group: GROUP.LAYOUT,
  container: { slots: [{ name: 'default', title: '弹层内容' }] },
  propsSchema: [
    {
      section: SECTION.PROPS,
      name: 'visible',
      label: '默认打开（预览态）',
      control: CONTROL.SWITCH,
    },
    { section: SECTION.PROPS, name: 'title', label: '标题', control: CONTROL.INPUT },
    {
      section: SECTION.PROPS,
      name: 'width',
      label: '面板宽度（px）',
      control: CONTROL.NUMBER,
      min: 240,
      max: 1200,
    },
    {
      section: SECTION.PROPS,
      name: 'maskClosable',
      label: '点遮罩关闭',
      control: CONTROL.SWITCH,
    },
    {
      section: SECTION.PROPS,
      name: 'showClose',
      label: '显示关闭按钮',
      control: CONTROL.SWITCH,
    },
  ],
  defaultProps: () => ({
    visible: false,
    title: '弹层标题',
    width: 480,
    maskClosable: true,
    showClose: true,
  }),
  defaultStyle: () => ({ padding: 20, background: '#ffffff', radius: 12 }),
  loader: () => import('./index.vue'),
});
