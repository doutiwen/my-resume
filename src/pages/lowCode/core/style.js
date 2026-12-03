// 样式转换：把 IR 中收敛后的 style 字段映射为 Vue 可用的 CSS 对象
const PX_FIELDS = ['width', 'height', 'padding', 'margin', 'fontSize', 'radius'];

// 数值自动补 px，字符串原样透传（支持 "8px 12px" 这类简写）
function withUnit(value) {
  if (value === '' || value == null) return undefined;
  return typeof value === 'number' ? `${value}px` : value;
}

/**
 * style -> CSS 对象
 * extraCss 最后合并，拥有最高优先级，保证可以覆盖任意属性
 */
export function styleToCss(style = {}) {
  const css = {};

  // 简写边距先应用，四边具体值随后覆盖
  for (const field of PX_FIELDS) {
    if (style[field] != null) {
      const key = field === 'radius' ? 'borderRadius' : field;
      css[key] = withUnit(style[field]);
    }
  }

  for (const side of ['Top', 'Right', 'Bottom', 'Left']) {
    if (style[`padding${side}`] != null) {
      css[`padding${side}`] = withUnit(style[`padding${side}`]);
    }
    if (style[`margin${side}`] != null) {
      css[`margin${side}`] = withUnit(style[`margin${side}`]);
    }
  }

  if (style.gap != null) css.gap = withUnit(style.gap);
  if (style.opacity != null) css.opacity = style.opacity;
  if (style.display) css.display = style.display;
  if (style.background) css.background = style.background;
  if (style.color) css.color = style.color;
  if (style.border) css.border = style.border;
  if (style.fontFamily) css.fontFamily = style.fontFamily;
  if (style.fontWeight) css.fontWeight = style.fontWeight;
  if (style.textAlign) css.textAlign = style.textAlign;
  if (style.lineHeight) css.lineHeight = style.lineHeight;

  // 自由定位：脱离文档流，按坐标摆放
  if (style.positionMode === 'free') {
    css.position = 'absolute';
    css.left = withUnit(style.x ?? 0);
    css.top = withUnit(style.y ?? 0);
  }

  // 自由样式兜底：允许任意 CSS 覆盖
  if (style.extraCss && typeof style.extraCss === 'object') {
    Object.assign(css, style.extraCss);
  }

  return css;
}

// 属性面板使用的样式字段清单，保证面板与转换逻辑同源
export const STYLE_FIELDS = [
  { name: 'width', label: '宽度', control: 'Size' },
  { name: 'height', label: '高度', control: 'Size' },

  // 边距：统一 / 分别设置两种模式，由字段联动控制显隐
  {
    name: 'splitSpacing',
    label: '边距模式',
    control: 'Select',
    options: [
      { label: '统一设置', value: false },
      { label: '分别设置', value: true },
    ],
  },
  {
    name: 'padding',
    label: '内边距',
    control: 'Size',
    visibleWhen: { field: 'splitSpacing', equals: false, emptyValue: false },
  },
  {
    name: 'margin',
    label: '外边距',
    control: 'Size',
    visibleWhen: { field: 'splitSpacing', equals: false, emptyValue: false },
  },
  { name: 'paddingTop', label: '内边距-上', control: 'Size', visibleWhen: { field: 'splitSpacing', equals: true } },
  { name: 'paddingRight', label: '内边距-右', control: 'Size', visibleWhen: { field: 'splitSpacing', equals: true } },
  { name: 'paddingBottom', label: '内边距-下', control: 'Size', visibleWhen: { field: 'splitSpacing', equals: true } },
  { name: 'paddingLeft', label: '内边距-左', control: 'Size', visibleWhen: { field: 'splitSpacing', equals: true } },
  { name: 'marginTop', label: '外边距-上', control: 'Size', visibleWhen: { field: 'splitSpacing', equals: true } },
  { name: 'marginRight', label: '外边距-右', control: 'Size', visibleWhen: { field: 'splitSpacing', equals: true } },
  { name: 'marginBottom', label: '外边距-下', control: 'Size', visibleWhen: { field: 'splitSpacing', equals: true } },
  { name: 'marginLeft', label: '外边距-左', control: 'Size', visibleWhen: { field: 'splitSpacing', equals: true } },

  { name: 'gap', label: '子元素间距', control: 'Number' },
  {
    name: 'display',
    label: '显示方式',
    control: 'Select',
    options: [
      { label: '块级', value: 'block' },
      { label: '行内块', value: 'inline-block' },
      { label: '弹性', value: 'flex' },
      { label: '行内', value: 'inline' },
      { label: '隐藏', value: 'none' },
    ],
  },
  { name: 'background', label: '背景', control: 'Color' },
  { name: 'color', label: '文字颜色', control: 'Color' },
  { name: 'fontSize', label: '字号', control: 'Number' },
  {
    name: 'fontWeight',
    label: '字重',
    control: 'Select',
    options: [
      { label: '常规', value: 400 },
      { label: '中等', value: 500 },
      { label: '加粗', value: 700 },
    ],
  },
  {
    name: 'textAlign',
    label: '对齐',
    control: 'Select',
    options: [
      { label: '左', value: 'left' },
      { label: '居中', value: 'center' },
      { label: '右', value: 'right' },
    ],
  },
  { name: 'radius', label: '圆角', control: 'Number' },
  { name: 'border', label: '边框', control: 'Input' },
  { name: 'opacity', label: '透明度', control: 'Number', min: 0, max: 1, step: 0.1 },

  // 自由定位：需要父容器 position: relative
  {
    name: 'positionMode',
    label: '布局方式',
    control: 'Select',
    options: [
      { label: '跟随文档流', value: 'flow' },
      { label: '自由定位', value: 'free' },
    ],
  },
  { name: 'x', label: 'X 坐标', control: 'Number', visibleWhen: { field: 'positionMode', equals: 'free' } },
  { name: 'y', label: 'Y 坐标', control: 'Number', visibleWhen: { field: 'positionMode', equals: 'free' } },

  // 自由样式：任意 CSS 属性，优先级最高
  { name: 'extraCss', label: '自定义 CSS', control: 'Json' },
];
