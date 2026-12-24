// 图片组件：支持静态地址与 {{ }} 插值，空地址与加载失败都有占位
import { defineManifest } from '../../../core/manifest';
import { CONTROL, GROUP, SECTION } from '../../../core/constants';

export default defineManifest({
  type: 'LcImage',
  title: '图片',
  group: GROUP.VISUAL,
  propsSchema: [
    { section: SECTION.PROPS, name: 'src', label: '图片地址', control: CONTROL.INPUT },
    { section: SECTION.PROPS, name: 'alt', label: '替代文字', control: CONTROL.INPUT },
    {
      section: SECTION.PROPS,
      name: 'fit',
      label: '填充方式',
      control: CONTROL.SELECT,
      options: [
        { label: '裁剪填满', value: 'cover' },
        { label: '完整显示', value: 'contain' },
        { label: '拉伸填满', value: 'fill' },
      ],
    },
  ],
  defaultProps: () => ({ src: '', alt: '图片', fit: 'cover' }),
  defaultStyle: () => ({ width: '100%', height: 200, radius: 8, background: '#f2f4f7' }),
  loader: () => import('./index.vue'),
});
