/**
 * 道路横断面模板表
 *
 * 双轨说明
 *   权宜：本表是按道路等级手写的简化模板（3~5 层）
 *   真实做法：取《城市道路工程设计规范》与地方标准的横断面设计图，
 *     含中央分隔带、侧分带、非机动车道、绿化带、路缘石等完整分层
 *
 * 为什么用"模板"而不是"给每条路设宽度"
 *   真实道路不是一条带子，而是按等级套用一套标准横断面。
 *   一旦把横断面表达成"若干层，每层有类型和宽度"，
 *   放样、材质、顶点色、标线位置就全都有了统一来源，
 *   不再散落在各处硬编码。
 *
 * 注意：layers 的 width 之和必须等于 width，
 * 放样时按层依次累加偏移，任何不一致都会导致路面宽度错位。
 */

export const ROAD_TEMPLATES = {
  // 主干路：双向六车道 + 中央分隔带 + 两侧人行道
  arterial: {
    id: 'arterial',
    label: '主干路',
    width: 42,
    layers: [
      { type: 'sidewalk', width: 4.5 },
      { type: 'verge', width: 2.0 },
      { type: 'carriageway', width: 13.0 },
      { type: 'median', width: 3.0 },
      { type: 'carriageway', width: 13.0 },
      { type: 'verge', width: 2.0 },
      { type: 'sidewalk', width: 4.5 },
    ],
  },

  // 次干路：双向四车道 + 窄中央分隔 + 人行道
  collector: {
    id: 'collector',
    label: '次干路',
    width: 26,
    layers: [
      { type: 'sidewalk', width: 3.5 },
      { type: 'carriageway', width: 9.0 },
      { type: 'median', width: 1.0 },
      { type: 'carriageway', width: 9.0 },
      { type: 'sidewalk', width: 3.5 },
    ],
  },

  // 支路：双向两车道 + 人行道，没有中央分隔
  local: {
    id: 'local',
    label: '支路',
    width: 12,
    layers: [
      { type: 'sidewalk', width: 2.5 },
      { type: 'carriageway', width: 7.0 },
      { type: 'sidewalk', width: 2.5 },
    ],
  },
};

/**
 * 各层的基础色（sRGB 十六进制）
 * 沥青反照率很低（0.05~0.1），千万不要调成中灰，否则会像水泥跑道
 */
export const ROAD_LAYER_COLORS = {
  carriageway: '#2f3438',
  sidewalk: '#8d8b84',
  verge: '#5c6b45',
  median: '#5c6b45',
};
