// 低代码内核常量：所有枚举集中在此，避免出现旧代码里 '基础'/'图表配置' 这类自由字符串

// 组件分组（组件库与属性面板共用同一来源）
export const GROUP = Object.freeze({
  BASE: 'base',
  LAYOUT: 'layout',
  FORM: 'form',
  DISPLAY: 'display',
  CHART: 'chart',
  VISUAL: 'visual',
  CUSTOM: 'custom',
});

// 分组展示名
export const GROUP_LABEL = Object.freeze({
  base: '基础组件',
  layout: '容器组件',
  form: '表单组件',
  display: '数据展示',
  chart: '图表组件',
  visual: '视觉组件',
  custom: '自定义组件',
});

// 属性四分区：IR 中 props/style/events/data 各管一块
export const SECTION = Object.freeze({
  PROPS: 'props',
  STYLE: 'style',
  EVENTS: 'events',
  DATA: 'data',
});

// 属性控件类型（由控件注册表映射到具体实现）
export const CONTROL = Object.freeze({
  INPUT: 'Input',
  TEXTAREA: 'Textarea',
  NUMBER: 'Number',
  SWITCH: 'Switch',
  SELECT: 'Select',
  COLOR: 'Color',
  SIZE: 'Size',
  JSON: 'Json',
  DATA_SOURCE: 'DataSource',
  // 表格列配置：行式编辑 + 从数据源字段一键生成
  COLUMNS: 'Columns',
  // 键值对行式编辑：查询参数、请求头等
  KEY_VALUE: 'KeyValue',
  EVENT_LIST: 'EventList',
});

// 交互动作类型：动作是纯数据，可被历史、导出、AI 复用
export const OP = Object.freeze({
  SET_PROPS: 'setProps',
  SET_STATE: 'setState',
  NAVIGATE: 'navigate',
  // 切换多页容器的当前页：target 是多页容器，payload.page 是页面 key
  SWITCH_PAGE: 'switchPage',
  EMIT: 'emit',
  REQUEST: 'request',
});

// 数据源类型
export const DATA_KIND = Object.freeze({
  STATIC: 'static',
  HTTP: 'http',
  EXPR: 'expr',
});

// 运行模式
export const MODE = Object.freeze({
  EDIT: 'edit',
  PREVIEW: 'preview',
});

// 组件契约版本：远端组件据此判断宿主兼容性
export const SDK_VERSION = '1.0.0';

// 文档结构版本：用于后续迁移
export const DOC_VERSION = 1;
