/**
 * 可用区判定
 *
 * 回答三个问题：
 *   1. 这个点能不能放路？（坡度不能太陡、不能在水里、不能出界）
 *   2. 这个点能不能盖楼？（坡度阈值更严）
 *   3. 这个点是不是水面？（河道与河岸带都算"不可建设"）
 *
 * 双轨说明
 *   权宜：坡度阈值、离水净距按经验给定
 *   真实做法：可用区来自国土空间规划的适建区评价，
 *     综合坡度、地质灾害、生态红线、基本农田、蓝线等多因子，
 *     本模块就是那张图的简化版
 *
 * 注意：坡度一律走 terrain.sampleSlope，不自己另算一套差分，
 * 否则选址结果和地形会对不上（架构铁律的延伸）
 */

export const DEFAULT_SUITABILITY = {
  // 道路允许的最大坡度（tan 值），约 12.4°
  maxRoadSlope: 0.22,
  // 建筑允许的最大坡度，约 9°。比道路更严，因为台地整平代价更高
  maxBuildingSlope: 0.16,
  // 边界收缩比例，避免要素贴到地形边缘
  edgeMarginRatio: 0.02,
};

/**
 * @param {object} options
 * @param {object} options.terrain   地形（含 sampleSlope）
 * @param {object} options.riverField 河道距离场（含 sampleDistance）
 * @param {Array}  options.rivers    河道数组
 * @param {number} options.halfSize  世界半径
 * @param {object} [options.params]  阈值覆盖
 */
export function createSuitability({ terrain, riverField, rivers, halfSize, params = {} }) {
  const cfg = { ...DEFAULT_SUITABILITY, ...params };
  const river = rivers?.[0] || null;
  // 河道 + 河岸全算不可建设，取河床半宽 + 河岸宽
  const channelLimit = river ? river.halfWidth + river.bankWidth : 0;
  const boundary = halfSize * (1 - cfg.edgeMarginRatio);

  /** 是否落在河道或河岸带内 */
  function isWater(x, z) {
    if (!riverField || !river) return false;
    return riverField.sampleDistance(x, z) < channelLimit;
  }

  /** 是否在世界范围内 */
  function isInside(x, z) {
    return Math.abs(x) <= boundary && Math.abs(z) <= boundary;
  }

  /** 采样坡度（tan 值） */
  function getSlope(x, z) {
    return terrain.sampleSlope(x, z);
  }

  /** 能否作为路网节点 */
  function isRoadNode(x, z) {
    return isInside(x, z) && !isWater(x, z) && getSlope(x, z) <= cfg.maxRoadSlope;
  }

  /** 能否用于建筑（后续地块与建筑模块使用） */
  function isBuildable(x, z) {
    return isInside(x, z) && !isWater(x, z) && getSlope(x, z) <= cfg.maxBuildingSlope;
  }

  return {
    config: cfg,
    channelLimit,
    isWater,
    isInside,
    getSlope,
    isRoadNode,
    isBuildable,
  };
}
