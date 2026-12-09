/**
 * 地块细分（lot）
 *
 * 把每个街区递归二分，直到地块面积不超过阈值。
 *
 * 为什么用递归二分而不是 Voronoi / 网格切分
 *   街区本身就是四边形，二分后仍然是四边形，几何始终可控、没有退化情况；
 *   而 Voronoi 需要先布种子点、再求胞腔裁剪，实现和调参成本都高得多，
 *   视觉收益却不大 —— 真实地块在俯视图里看就是一片大大小小的正交矩形。
 *
 * 切分方向
 *   永远沿「较长的那一边」横切，让地块趋于方形。
 *   不这么做的话会切出又长又窄的条状地块，后续放建筑会很难看。
 *
 * 台地继承
 *   同一街区的所有地块共用该街区的台面高程与体块底部。
 *   一个街区一块台地是竖向设计的真实做法（整平一次，多家共用），
 *   也让相邻建筑之间不会出现莫名其妙的台阶。
 *
 * 双轨说明
 *   权宜：递归二分 + 随机切分比例
 *   真实做法：地块边界来自地籍图（宗地图），面积与用途由控规给定
 *
 * 零 three.js 依赖，可整体搬进 Worker。
 */

import { createPrng } from './prng.js';
import {
  area,
  distance2d,
  ensureCounterClockwise,
  insetPolygon,
  insetPolygonPerEdge,
  lerp2d,
} from './polygon.js';

export const DEFAULT_LOT_PARAMS = {
  // 地块面积上限：超过就继续切（550 m² 约 23×23m）。
  // 退线改成按路宽之后单个街区可用地变小，这个上限同步下调，
  // 否则每个街区只能切出三五块地，城市肌理会显得过于粗放
  maxLotArea: 550,
  // 地块面积下限：小于这个的碎片直接丢弃
  minLotArea: 180,
  // 递归深度上限，防止极端情况下无限切分
  maxDepth: 6,
  // 切分位置比例范围，保证地块大小有变化但不会切出极端碎条
  splitRatioMin: 0.38,
  splitRatioMax: 0.62,
  // 建筑退线：在地块边界（已经退到道路边缘）之上再退的距离
  setback: 3,
};

/**
 * 递归二分
 * @param {Array} poly 四边形（逆时针）
 * @param {object} cfg 参数
 * @param {object} prng 随机源
 * @param {Array} out 输出
 * @param {number} depth 当前深度
 */
function subdivide(poly, cfg, prng, out, depth) {
  const polyArea = area(poly);

  if (poly.length !== 4 || polyArea <= cfg.maxLotArea || depth >= cfg.maxDepth) {
    out.push(poly);
    return;
  }

  const [a, b, c, d] = poly;
  const lenAB = distance2d(a, b);
  const lenBC = distance2d(b, c);
  const t = prng.range(cfg.splitRatioMin, cfg.splitRatioMax);

  if (lenAB >= lenBC) {
    // 较长的是 AB 方向 → 横切 AB，把它一分为二
    const p = lerp2d(a, b, t);
    const q = lerp2d(d, c, t);
    subdivide([a, p, q, d], cfg, prng, out, depth + 1);
    subdivide([p, b, c, q], cfg, prng, out, depth + 1);
  } else {
    // 较长的是 BC 方向 → 横切 BC
    const p = lerp2d(a, d, t);
    const q = lerp2d(b, c, t);
    subdivide([a, b, q, p], cfg, prng, out, depth + 1);
    subdivide([p, q, c, d], cfg, prng, out, depth + 1);
  }
}

/**
 * @param {object} options
 * @param {Array} options.blocks buildBlocks 的产物
 * @param {number} options.seed 随机种子
 * @param {object} [options.params]
 * @returns {Array} lots
 */
export function buildLots({ blocks, seed = 1, params = {} }) {
  const cfg = { ...DEFAULT_LOT_PARAMS, ...params };
  const prng = createPrng(seed >>> 0);

  const lots = [];
  let sequence = 0;

  for (const block of blocks) {
    // 退线口径：街区边界就是道路中心线，所以每条边要退「该道路半宽 + 退线距离」。
    // 早期版本对所有边统一退 3m，结果街角建筑的轮廓探进了人行道
    // （实测有 304 棵树长在楼里），本质是把退线算到了车行道中间
    const edgeWidths = block.edgeWidths;
    const inset =
      edgeWidths && edgeWidths.length === block.polygon.length
        ? insetPolygonPerEdge(
            block.polygon,
            edgeWidths.map((width) => width / 2 + cfg.setback)
          )
        : insetPolygon(block.polygon, cfg.setback);

    const insetArea = area(inset);
    if (!Number.isFinite(insetArea) || insetArea < cfg.minLotArea) continue;

    const pieces = [];
    subdivide(ensureCounterClockwise(inset), cfg, prng, pieces, 0);

    for (const polygon of pieces) {
      const lotArea = area(polygon);
      if (lotArea < cfg.minLotArea) continue;

      lots.push({
        id: `lot-${sequence++}`,
        blockId: block.id,
        polygon,
        // 台地高程与体块底部直接继承街区，保证同一街区内的地块完全共面
        elevation: block.elevation,
        bedrockBottom: block.bedrockBottom,
        area: lotArea,
      });
    }
  }

  return lots;
}
