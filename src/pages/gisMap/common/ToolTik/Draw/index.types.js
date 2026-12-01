/**
 * 绘制工具类型
 * 与内核契约 DrawType 保持一致：OL 的 Draw 交互原生支持这几种几何，
 * 因此不再需要像旧版那样为每种几何各写一个类
 */
export const ToolCode = {
  POINT: 'Point',
  LINE: 'LineString',
  POLYGON: 'Polygon',
  CIRCLE: 'Circle',
  RECTANGLE: 'Rectangle',
};

/** 工具栏展示顺序与文案 */
export const DRAW_TOOLS = [
  { code: ToolCode.POINT, label: '点' },
  { code: ToolCode.LINE, label: '线' },
  { code: ToolCode.POLYGON, label: '面' },
  { code: ToolCode.CIRCLE, label: '圆' },
  { code: ToolCode.RECTANGLE, label: '矩形' },
];
