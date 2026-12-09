/**
 * 街区划分（block）
 *
 * 街区 = 被四条道路围合出来的一个格子。
 *
 * 为什么可以这么简单地判定
 *   本项目的路网是"带抖动的网格拓扑"：节点按 (i, j) 二维下标组织，
 *   边只连接相邻下标。所以一个格子 (i,j) 成为街区，当且仅当围合它的
 *   四条边都存在、且四个节点都通过了可用区判定。
 *   不需要通用的平面图找面算法（半边遍历、最小环），成本差一个数量级。
 *
 *   缺失的边意味着那里是河道、陡坡或者边界，格子自然不成立 —— 这恰好是
 *   我们想要的结果，而不是需要修补的异常。
 *
 * 台地高程
 *   每个街区给一个平整的台面高程，而不是让地面跟着地形起伏。
 *   理由是后续建筑要"坐在"平地上：一片地块里如果地形有 2m 起伏，
 *   楼要么悬空一半、要么埋进去一半。台地化（terracing）是坡地开发的
 *   真实做法，也是本方案里最省事、最不容易出破绽的一招。
 *
 * 双轨说明
 *   权宜：网格格子 + 平均路面的台地高程
 *   真实做法：地块边界来自控规/地籍数据，台地高程来自竖向设计图
 *
 * 零 three.js 依赖，可整体搬进 Worker。
 */

import { area, centroid, ensureCounterClockwise } from './polygon.js';

export const DEFAULT_BLOCK_PARAMS = {
  // 小于这个面积的格子不算街区（多半是路网边缘的碎片）
  minArea: 400,
  // 四角地形高差上限。超过就放弃该街区（相当于悬崖级落差，无法开发）
  maxGroundSpread: 18,
  // 挡土墙最大高度：台面高程会被钳制在「最低角地面 + 该值」以内。
  // 不直接丢弃起伏大的街区，而是做成"挖填结合"的台地：
  // 低的一侧露出不超过该高度的挡土墙，高的一侧被地形切掉一部分，
  // 这比"有路无地"的空档更接近真实坡地开发
  maxWallHeight: 6,
  // 台面相对「四个角节点平均路面高程」的下沉量，保证台地不高于路面
  platformDrop: 0.05,
  // 台地体块向下延伸的深度，用于遮住地形与台面之间的空隙
  bedrockDepth: 12,
};

/** 边的主键：下标对无序 */
function edgeKey(a, b) {
  return a < b ? `${a}_${b}` : `${b}_${a}`;
}

/**
 * 顶点顺序反过来之后，边也跟着换了位置，宽度数组必须同步重排
 * n 边形的反向顶点顺序中，新第 i 条边对应原第 (n-2-i) 条边
 */
function reverseEdgeWidths(widths) {
  const n = widths.length;
  return widths.map((_, i) => widths[(n - 2 - i + n) % n]);
}

/**
 * @param {object} options
 * @param {Array} options.nodes 路网节点（含 i / j / x / z / y / valid）
 * @param {Array} options.roads 三维道路（含 fromIndex / toIndex / bridge）
 * @param {number} options.maxIndex 网格下标范围
 * @param {number} options.size 网格每边节点数
 * @param {object} options.terrain 地形（用于算台地底部）
 * @param {object} [options.params]
 * @returns {Array} blocks
 */
export function buildBlocks({ nodes, roads, maxIndex, size, terrain, params = {} }) {
  const cfg = { ...DEFAULT_BLOCK_PARAMS, ...params };

  // 建立边 → 道路 的映射。桥不参与围合：桥跨在河道上，围出来的不可能是可用街区。
  // 保留整条道路（而不只是"存在与否"），因为地块退线要知道这条边的路有多宽
  const edgeRoads = new Map();
  for (const road of roads) {
    if (road.bridge) continue;
    edgeRoads.set(edgeKey(road.fromIndex, road.toIndex), road);
  }

  const gridIndex = (i, j) => (j + maxIndex) * size + (i + maxIndex);

  const blocks = [];
  let sequence = 0;

  for (let j = -maxIndex; j < maxIndex; j++) {
    for (let i = -maxIndex; i < maxIndex; i++) {
      const a = nodes[gridIndex(i, j)];
      const b = nodes[gridIndex(i + 1, j)];
      const c = nodes[gridIndex(i + 1, j + 1)];
      const d = nodes[gridIndex(i, j + 1)];

      if (!a || !b || !c || !d) continue;
      if (!a.valid || !b.valid || !c.valid || !d.valid) continue;

      const indexA = gridIndex(i, j);
      const indexB = gridIndex(i + 1, j);
      const indexC = gridIndex(i + 1, j + 1);
      const indexD = gridIndex(i, j + 1);

      const roadAB = edgeRoads.get(edgeKey(indexA, indexB));
      const roadBC = edgeRoads.get(edgeKey(indexB, indexC));
      const roadCD = edgeRoads.get(edgeKey(indexC, indexD));
      const roadDA = edgeRoads.get(edgeKey(indexD, indexA));

      if (!roadAB || !roadBC || !roadCD || !roadDA) continue;

      const rawPolygon = [
        [a.x, a.z],
        [b.x, b.z],
        [c.x, c.z],
        [d.x, d.z],
      ];
      const polygon = ensureCounterClockwise(rawPolygon);

      // 宽度按「顶点顺序」存：a→b、b→c、c→d、d→a。
      // 多边形被翻成逆时针后顶点顺序变了，宽度数组要跟着重排，
      // 否则退线会把主干路的宽度用到支路那条边上
      const edgeWidths =
        polygon === rawPolygon
          ? [roadAB.width, roadBC.width, roadCD.width, roadDA.width]
          : reverseEdgeWidths([roadAB.width, roadBC.width, roadCD.width, roadDA.width]);

      const blockArea = area(polygon);
      if (blockArea < cfg.minArea) continue;

      // 台地体块底部：取四角地形最低点再往下若干米，确保侧面墙能遮住地形
      let minGround = Infinity;
      let maxGround = -Infinity;
      for (const p of polygon) {
        const h = terrain.sampleHeight(p[0], p[1]);
        if (h < minGround) minGround = h;
        if (h > maxGround) maxGround = h;
      }

      // 起伏过大的街区不开发（相当于悬崖级落差）
      if (maxGround - minGround > cfg.maxGroundSpread) continue;

      // 台面高程 = 四角路面高程的均值 - 下沉量。
      // 用均值而不是最小值：最小值会把台地压到地块最低角，整个街区埋进土里；
      // 用均值则台地大致落在中间，低的一侧露出挡土墙、高的一侧被地形吃掉一点。
      const avgNodeY = (a.y + b.y + c.y + d.y) / 4;
      // 再钳一道挡土墙高度上限，避免极端起伏的街区出现十几米高的墙
      const elevation = Math.min(avgNodeY - cfg.platformDrop, minGround + cfg.maxWallHeight);

      const [cx, cz] = centroid(polygon);

      blocks.push({
        id: `block-${sequence++}`,
        // 网格下标，便于调试与后续按街区聚合
        i,
        j,
        polygon,
        center: [cx, cz],
        area: blockArea,
        // 与 polygon 的边一一对应的道路宽度（米），供地块按路宽退线
        edgeWidths,
        // 台面高程
        elevation,
        // 台地体块底部高程
        bedrockBottom: minGround - cfg.bedrockDepth,
      });
    }
  }

  return blocks;
}
