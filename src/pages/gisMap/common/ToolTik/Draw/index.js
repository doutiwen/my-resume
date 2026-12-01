/**
 * 绘制工具
 * 旧版为点/线/面/圆/矩形各写了一个类（DrawPoint2D 等，约 390 行 + 一个调度器），
 * 换到 OpenLayers 后这些差异都由 Draw 交互的 type 参数消化，只保留一层薄封装
 */
import { createDrawTool as createBaseTool } from './createDrawTool.js';

export { ToolCode, DRAW_TOOLS } from './index.types.js';

/**
 * 创建绘制工具
 * @param {{ kernel: object, layerId?: string }} options
 */
export function createDrawTool(options = {}) {
  return createBaseTool(options);
}

export default createDrawTool;
