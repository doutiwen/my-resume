// 表单项：标签 + 原生控件 + 校验提示，可在表单内注册，也可单独使用
import { defineManifest } from '../../../core/manifest';
import { CONTROL, GROUP, SECTION } from '../../../core/constants';

export default defineManifest({
  type: 'LcFormItem',
  title: '表单项',
  group: GROUP.FORM,
  propsSchema: [
    { section: SECTION.PROPS, name: 'label', label: '标签文字', control: CONTROL.INPUT },
    { section: SECTION.PROPS, name: 'name', label: '字段名', control: CONTROL.INPUT },
    { section: SECTION.PROPS, name: 'required', label: '必填', control: CONTROL.SWITCH },
    {
      section: SECTION.PROPS,
      name: 'control',
      label: '控件类型',
      control: CONTROL.SELECT,
      options: [
        { label: '输入框', value: 'input' },
        { label: '数字输入', value: 'number' },
        { label: '下拉选择', value: 'select' },
        { label: '开关', value: 'switch' },
      ],
    },
    { section: SECTION.PROPS, name: 'placeholder', label: '占位文案', control: CONTROL.INPUT },
    {
      section: SECTION.PROPS,
      name: 'options',
      label: '下拉选项（字符串或 { label, value }）',
      control: CONTROL.JSON,
    },
    {
      section: SECTION.PROPS,
      name: 'minLength',
      label: '最小长度（0 表示不校验）',
      control: CONTROL.NUMBER,
      min: 0,
      max: 100,
    },
    { section: SECTION.PROPS, name: 'pattern', label: '正则校验（可留空）', control: CONTROL.INPUT },
  ],
  defaultProps: () => ({
    label: '表单项',
    name: 'field',
    required: false,
    control: 'input',
    placeholder: '',
    options: [],
    minLength: 0,
    pattern: '',
  }),
  defaultStyle: () => ({}),
  loader: () => import('./index.vue'),
});
