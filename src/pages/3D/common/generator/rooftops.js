/**
 * 屋顶设备（rooftop clutter）
 *
 * 为什么必须做这一层
 *   一片楼顶全是干净的白盒子，是一眼就能看出"程序生成"的地方。
 *   真实城市的屋顶几乎从不空着：空调外机、冷却塔、水箱、电梯机房、
 *   排风井、女儿墙，杂乱但有一种共同的语言 —— 都是浅灰金属或混凝土、
 *   都不高、都贴着自己那一小块屋面。
 *   补上这些之后，即使从正上方俯视，城市也不会读成"积木"。
 *
 * 难点：可用屋面不等于建筑占位
 *   体量原型是多段拼出来的，顶面往往比底面小得多：
 *     · 裙房塔楼：底面 1×1，塔楼顶面只有 0.62×0.62
 *     · 双塔    ：顶面是两块 0.36×0.58，中间是空的天井
 *     · 围合式  ：四条翼的顶面在中院四周，中院是空的
 *     · 退台    ：顶面收到 0.52×0.52
 *   如果按底面随机撒设备，设备就会飘在裙房屋顶上方几米处。
 *   所以下面给每种原型显式列出"可用屋面矩形"，
 *   并标注该矩形所在的相对高度（围合式只到 0.82，其余到 1.0）。
 *   这张表必须与 render/BuildingPrototypes.js 的几何体保持同步 ——
 *   改那边的拼装就必须回来改这里，否则会出现悬空。
 *
 * 双轨说明
 *   权宜：随机撒参数化设备块，设备类型与数量按层数粗分
 *   真实做法：设备位置来自建筑设备图 / BIM 的机电构件，
 *     屋顶轮廓与女儿墙来自屋面排水图；近景应直接加载设备模型
 *
 * 零 three.js 依赖，可整体搬进 Worker。
 */

import { createPrng } from './prng.js';

export const DEFAULT_ROOFTOP_PARAMS = {
  // 低于这个层数不布置：低矮建筑多是坡屋顶或根本没有设备
  minFloors: 3,
  // 每栋楼的设备件数（不含高层追加的那一件）
  minProps: 1,
  maxProps: 3,
  // 高层再加一件：楼越高、机电设备越多
  tallFloors: 18,
  // 设备占其可用屋面矩形的最大比例。留出通行与检修空间
  maxFillRatio: 0.55,
  minFillRatio: 0.3,
  // 设备高度范围（米）
  minHeight: 1.2,
  maxHeight: 3.6,
  // 设备边长下限（米）。围合式的翼顶面在单位空间只有 0.12 宽，
  // 按比例算会得到 0.3m 的薄片，读起来像纸片而不是设备
  minSize: 0.9,
  // 设备基色（sRGB 0~1）：浅灰金属与混凝土，低饱和
  colors: [
    [0.72, 0.72, 0.71],
    [0.63, 0.64, 0.65],
    [0.78, 0.77, 0.74],
    [0.58, 0.6, 0.61],
  ],
};

/**
 * 各体量原型的可用屋面矩形（单位空间，底面中心为原点，占位 1×1）
 *   x / z  矩形中心
 *   w / d  矩形尺寸
 *   y      顶面相对建筑总高的比例（几何体顶面在单位空间的 y）
 * 这张表是"几何体 → 数据"的唯一映射，必须与 BuildingPrototypes.js 同步
 */
export const ROOF_ZONES = {
  // 单一体量：完整顶面
  block: [{ x: 0, z: 0, w: 0.8, d: 0.8, y: 1 }],
  // 长板楼：右侧有低附楼，屋面往左让开
  slab: [{ x: -0.08, z: 0, w: 0.6, d: 0.8, y: 1 }],
  // 围合式：四条翼顶面，中院是空的，且翼高只到 0.82
  courtyard: [
    { x: 0, z: 0.39, w: 0.7, d: 0.12, y: 0.82 },
    { x: 0, z: -0.39, w: 0.7, d: 0.12, y: 0.82 },
    { x: -0.39, z: 0, w: 0.12, d: 0.4, y: 0.82 },
    { x: 0.39, z: 0, w: 0.12, d: 0.4, y: 0.82 },
  ],
  // 裙房塔楼：只有塔楼顶面
  podium: [{ x: 0, z: 0, w: 0.5, d: 0.5, y: 1 }],
  // 双塔：两块独立顶面，中间天井不能放
  twin: [
    { x: -0.3, z: 0, w: 0.28, d: 0.48, y: 1 },
    { x: 0.3, z: 0, w: 0.28, d: 0.48, y: 1 },
  ],
  // 退台：收到最上一级
  stepped: [{ x: 0, z: 0, w: 0.42, d: 0.42, y: 1 }],
  // 八棱塔：内接于半径 0.5 的圆，0.6 见方的内切区域绝对安全
  octagon: [{ x: 0, z: 0, w: 0.6, d: 0.6, y: 1 }],
  // 收分塔：冠部顶面 0.68
  crown: [{ x: 0, z: 0, w: 0.56, d: 0.56, y: 1 }],
};

// 设备类型。hvac 与 penthouse 都是方块，只靠长宽高比例区分；
// tank 是圆柱，用另一套几何体
const PROP_KINDS = ['hvac', 'hvac', 'tank', 'penthouse'];

/**
 * @param {object} options
 * @param {Array} options.buildings buildBuildings 的产物（地标拉高后再调本函数）
 * @param {number} [options.seed]
 * @param {object} [options.params]
 * @returns {{ props: Array, stats: object }}
 */
export function buildRooftops({ buildings, seed = 1, params = {} }) {
  const cfg = { ...DEFAULT_ROOFTOP_PARAMS, ...params };
  const prng = createPrng(seed >>> 0);

  const props = [];
  let skipped = 0;

  for (const building of buildings) {
    if (building.floors < cfg.minFloors) {
      skipped++;
      continue;
    }

    const zones = ROOF_ZONES[building.prototype] || ROOF_ZONES.block;
    const count =
      prng.int(cfg.minProps, cfg.maxProps) + (building.floors >= cfg.tallFloors ? 1 : 0);

    // 建筑局部的旋转，设备必须跟着楼一起转，否则会歪在屋顶上
    const cos = Math.cos(building.rotation);
    const sin = Math.sin(building.rotation);

    for (let i = 0; i < count; i++) {
      const zone = prng.pick(zones);

      // 设备尺寸占可用屋面矩形的比例，留出检修通道
      const fillW = prng.range(cfg.minFillRatio, cfg.maxFillRatio);
      const fillD = prng.range(cfg.minFillRatio, cfg.maxFillRatio);
      const unitW = zone.w * fillW;
      const unitD = zone.d * fillD;

      // 在"矩形减去设备自身尺寸"的范围内随机落位，保证不出屋面
      const unitX = zone.x + prng.range(-0.5, 0.5) * (zone.w - unitW);
      const unitZ = zone.z + prng.range(-0.5, 0.5) * (zone.d - unitD);

      // 单位空间 → 世界。先换成建筑局部的米制偏移，再按建筑朝向旋转
      const offsetX = unitX * building.width;
      const offsetZ = unitZ * building.depth;
      // 局部 (x, z) → 世界：与建筑 rotation 的正向变换一致
      const worldX = building.center[0] + cos * offsetX + sin * offsetZ;
      const worldZ = building.center[1] - sin * offsetX + cos * offsetZ;

      const color = prng.pick(cfg.colors);
      const shade = prng.range(0.9, 1.1);

      // 尺寸落到世界单位后再兜一道下限，但上限不超过该屋面矩形本身，
      // 保证既不会变成薄片，也不会伸出屋面变成悬空
      const maxWorldW = zone.w * building.width;
      const maxWorldD = zone.d * building.depth;
      const worldW = Math.min(maxWorldW, Math.max(cfg.minSize, unitW * building.width));
      const worldD = Math.min(maxWorldD, Math.max(cfg.minSize, unitD * building.depth));

      props.push({
        id: `roof-${props.length}`,
        buildingId: building.id,
        kind: prng.pick(PROP_KINDS),
        center: [worldX, worldZ],
        // 坐在该屋面矩形所在的相对高度上（围合式只到 0.82）
        baseY: building.baseY + zone.y * building.height,
        rotation: building.rotation,
        width: worldW,
        depth: worldD,
        height: prng.range(cfg.minHeight, cfg.maxHeight),
        tint: [color[0] * shade, color[1] * shade, color[2] * shade],
      });
    }
  }

  return {
    props,
    stats: {
      rooftopPropCount: props.length,
      rooftopSkippedCount: skipped,
    },
  };
}
