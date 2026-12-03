// 文本组件：内容来自 props.text，预览态支持 {{ }} 插值
import { defineManifest } from '../../../core/manifest';
import { CONTROL, GROUP, SECTION } from '../../../core/constants';

export default defineManifest({
  type: 'LcText',
  title: '文本',
  group: GROUP.BASE,
  propsSchema: [
    { section: SECTION.PROPS, name: 'text', label: '文本内容', control: CONTROL.TEXTAREA },
  ],
  defaultProps: () => ({ text: '这是一段文本' }),
  defaultStyle: () => ({ fontSize: 14, color: '#1f2328' }),
  loader: () => import('./index.vue'),
});
