// 条件容器：when 表达式成立时才渲染子节点
// 编辑态始终展开，否则条件为假时子节点无法选中
import { defineManifest } from '../../../core/manifest';
import { CONTROL, GROUP, SECTION } from '../../../core/constants';

export default defineManifest({
  type: 'LcIf',
  title: '条件容器',
  group: GROUP.LAYOUT,
  container: { slots: [{ name: 'default', title: '条件成立时显示' }] },
  propsSchema: [
    {
      section: SECTION.PROPS,
      name: 'when',
      label: '条件表达式',
      control: CONTROL.INPUT,
      placeholder: '如 sources.rows.length > 0',
    },
  ],
  // 声明哪些属性是裸表达式（不带 {{ }}），静态分析据此抽取引用
  analysis: { expressions: ['when'] },
  defaultProps: () => ({ when: '' }),
  defaultStyle: () => ({}),
  loader: () => import('./index.vue'),
});
