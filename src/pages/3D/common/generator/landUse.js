/**
 * 用地性质（land use）
 *
 * 给每个地块贴一个用途标签，回答一个问题：这块地是干什么的。
 * 有了它，下游三件事才有依据：
 *   · 建筑：绿地不放楼，工业只长低层，商业 / 办公往高里长
 *   · 地面：地块面按用途配色（居住灰米、商业暖砂、办公冷灰、工业暗褐、绿地草色）
 *   · 统计：用地构成是规划方案的第一张表，HUD 要能直接读出比例
 *
 * 分配规则（权宜实现）
 *   ① 距市中心越近，商业 / 办公权重越高；越往外，工业与绿地权重越高
 *   ② 公园噪声：低频 FBM 超过阈值的地块成片划为绿地，
 *      不这么做绿地就会像撒芝麻一样均匀分布，看不出公园
 *   ③ 河岸绿带：离河道一定距离内提高绿地权重（滨水绿化是规划惯例）
 *   ④ 大地块偏工业与绿地、小地块偏居住（与真实供地规律一致）
 *   所有权重都是"抽样概率"，不是硬性分界 —— 硬分界会在地图上留下
 *   一圈肉眼可见的同心圆，比混布更假。
 *
 * 双轨说明
 *   权宜：中心度 + 噪声团块 + 面积偏置的加权抽样
 *   真实做法：用地性质来自控制性详细规划图（GB 50137 用地分类），
 *     每块地有明确的用地代码、容积率与建筑限高，本模块就是那张图的简化版
 *
 * 零 three.js 依赖，可整体搬进 Worker。
 */

import { clamp, fbm2D } from './noise.js';
import { createPrng, deriveSeed } from './prng.js';
import { centroid } from './polygon.js';

/**
 * 用地代码
 * 说明：真实国标里商业、办公同属 B 类（商业服务业设施用地），
 * 这里拆成 C / B 两个码，是为了让配色与统计一眼能分出"逛街的地方"和"上班的地方"。
 */
export const LAND_USE = {
  RESIDENTIAL: 'R',
  COMMERCIAL: 'C',
  BUSINESS: 'B',
  INDUSTRIAL: 'M',
  GREEN: 'G',
};

/** 展示顺序：从"人住的"到"人不去的"，图例读起来有逻辑 */
export const LAND_USE_ORDER = ['R', 'C', 'B', 'M', 'G'];

/** 用地元数据，供 HUD 图例与统计使用 */
export const LAND_USE_META = {
  R: { code: 'R', name: '居住' },
  C: { code: 'C', name: '商业' },
  B: { code: 'B', name: '办公' },
  M: { code: 'M', name: '工业' },
  G: { code: 'G', name: '绿地' },
};

/**
 * 地块面配色（十六进制）
 * 放在生成层是为了让渲染与 HUD 图例共用同一份色值，
 * 避免"面板上的绿地是翠绿、地面上的绿地是墨绿"这种对不上的问题。
 * 色相刻意都压得比较低：城市俯瞰图里最先读出来的是明度关系，不是饱和度。
 */
export const LAND_USE_COLORS = {
  R: '#9a9284', // 居住：灰米色，最中性、占比最大
  C: '#a58d72', // 商业：暖砂色，像石材铺装与广告灯箱的混合基调
  B: '#8e959b', // 办公：冷灰色，接近玻璃与金属的基调
  M: '#8a8072', // 工业：暗褐灰，像水泥地与锈迹
  G: '#6b8547', // 绿地：草色，比地形草地略亮，避免和山坡糊在一起
};

/** 真实项目做法说明，供 HUD 的说明区展示 */
export const LAND_USE_REAL_WORLD_NOTE =
  '用地性质来自控规图（GB 50137 用地分类），每块地有明确代码、容积率与限高；本页用中心度 + 噪声团块 + 面积偏置近似';

export const DEFAULT_LAND_USE_PARAMS = {
  // 中心距离分档（相对 halfSize）：核心区 / 中间区 / 外围区
  coreRatio: 0.2,
  midRatio: 0.55,
  // 三档的基准权重，之间线性过渡
  coreWeights: { R: 0.18, C: 0.42, B: 0.32, M: 0.01, G: 0.07 },
  midWeights: { R: 0.5, C: 0.16, B: 0.18, M: 0.05, G: 0.11 },
  outerWeights: { R: 0.4, C: 0.05, B: 0.05, M: 0.28, G: 0.22 },
  // 公园噪声：频率越低，公园越大；阈值越低，绿地越多
  parkScale: 0.0016,
  parkThreshold: 0.6,
  // 噪声超过阈值后绿地权重的放大倍数（1 表示不放大）
  parkBoost: 6,
  // 河岸绿带：从河道边缘起算的宽度（米）与绿地权重放大倍数
  riverGreenWidth: 90,
  riverGreenBoost: 3,
  // 面积偏置：大地块更可能是工业与绿地，小地块更可能是居住
  largeLotArea: 700,
  largeLotIndustrialBoost: 1.8,
  largeLotGreenBoost: 1.4,
  smallLotArea: 260,
  smallLotIndustrialScale: 0.35,
};

/** 两套权重按 t 线性混合 */
function blendWeights(from, to, t) {
  const out = {};
  for (const code of LAND_USE_ORDER) {
    const a = from[code] ?? 0;
    const b = to[code] ?? 0;
    out[code] = a + (b - a) * t;
  }
  return out;
}

/** 按中心距离取三档权重之间的过渡值 */
function weightsAt(distRatio, cfg) {
  if (distRatio <= cfg.coreRatio) return { ...cfg.coreWeights };
  if (distRatio <= cfg.midRatio) {
    const t = (distRatio - cfg.coreRatio) / Math.max(1e-6, cfg.midRatio - cfg.coreRatio);
    return blendWeights(cfg.coreWeights, cfg.midWeights, t);
  }
  const t = clamp((distRatio - cfg.midRatio) / Math.max(1e-6, 1 - cfg.midRatio), 0, 1);
  return blendWeights(cfg.midWeights, cfg.outerWeights, t);
}

/** 按权重抽样一个用地代码。权重全为 0 时兜底成居住 */
function weightedPick(weights, prng) {
  let total = 0;
  for (const code of LAND_USE_ORDER) total += Math.max(0, weights[code] ?? 0);
  if (total <= 0) return LAND_USE.RESIDENTIAL;

  let roll = prng.next() * total;
  for (const code of LAND_USE_ORDER) {
    roll -= Math.max(0, weights[code] ?? 0);
    if (roll <= 0) return code;
  }
  return LAND_USE.RESIDENTIAL;
}

/**
 * 给每个地块写入 landUse
 *
 * 会就地修改传入的 lots，所以必须在 buildBuildings 之前调用。
 *
 * @param {object} options
 * @param {Array} options.lots buildLots 的产物
 * @param {number} [options.halfSize] 世界半径，用于中心距离归一化
 * @param {number} [options.seed]
 * @param {object} [options.riverField] 河道距离场（含 sampleDistance）
 * @param {Array} [options.rivers] 河道数组（取河床半宽 + 河岸宽）
 * @param {object} [options.params]
 * @returns {{ stats: object }}
 */
export function assignLandUse({
  lots,
  halfSize = 1000,
  seed = 1,
  riverField = null,
  rivers = [],
  params = {},
}) {
  const cfg = { ...DEFAULT_LAND_USE_PARAMS, ...params };
  const prng = createPrng(deriveSeed(seed, 'landuse'));
  const noiseSeed = deriveSeed(seed, 'landuse-noise');

  const river = rivers?.[0] || null;
  const channelLimit = river ? river.halfWidth + river.bankWidth : 0;
  const canUseRiver = Boolean(riverField && river && channelLimit > 0);

  const counts = { R: 0, C: 0, B: 0, M: 0, G: 0 };
  const areas = { R: 0, C: 0, B: 0, M: 0, G: 0 };
  let totalArea = 0;

  for (const lot of lots) {
    const [cx, cz] = centroid(lot.polygon);
    const distRatio = Math.hypot(cx, cz) / Math.max(1, halfSize);

    const weights = weightsAt(distRatio, cfg);

    // ---- ② 公园团块 ----
    const parkNoise = fbm2D(cx * cfg.parkScale, cz * cfg.parkScale, noiseSeed, { octaves: 3 });
    if (parkNoise > cfg.parkThreshold) {
      const strength = clamp(
        (parkNoise - cfg.parkThreshold) / Math.max(1e-6, 1 - cfg.parkThreshold),
        0,
        1
      );
      weights.G *= 1 + strength * (cfg.parkBoost - 1);
    }

    // ---- ③ 河岸绿带 ----
    if (canUseRiver) {
      const distanceToBank = riverField.sampleDistance(cx, cz) - channelLimit;
      if (distanceToBank >= 0 && distanceToBank < cfg.riverGreenWidth) {
        // 越靠水越绿：绿带外侧渐隐，避免出现一条直边
        const t = 1 - distanceToBank / cfg.riverGreenWidth;
        weights.G *= 1 + t * (cfg.riverGreenBoost - 1);
      }
    }

    // ---- ④ 面积偏置 ----
    if (lot.area >= cfg.largeLotArea) {
      weights.M *= cfg.largeLotIndustrialBoost;
      weights.G *= cfg.largeLotGreenBoost;
    } else if (lot.area <= cfg.smallLotArea) {
      weights.M *= cfg.smallLotIndustrialScale;
    }

    const code = weightedPick(weights, prng);
    lot.landUse = code;
    counts[code]++;
    areas[code] += lot.area;
    totalArea += lot.area;
  }

  // 比例按面积算而不是按地块数：规划里说的"绿化率 30%"就是面积口径
  const ratios = {};
  for (const code of LAND_USE_ORDER) {
    ratios[code] = totalArea > 0 ? areas[code] / totalArea : 0;
  }

  return {
    stats: {
      counts,
      areas,
      ratios,
      totalArea,
      greenLotCount: counts.G,
    },
  };
}
