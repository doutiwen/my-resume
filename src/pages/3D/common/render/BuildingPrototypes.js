/**
 * 建筑体量原型表
 *
 * 8 种体量轮廓，全部建在"单位空间"里：
 *   · 底面落在 y = 0
 *   · 平面占位不超出 [-0.5, 0.5] × [-0.5, 0.5]
 *   · 总高为 1
 *
 * 这样实例矩阵只要「平移 · 绕 Y 旋转 · 缩放(宽, 高, 深)」就能把原型变成任意一栋楼，
 * 原型本身完全不需要关心真实尺寸。约束"占位不超出单位盒"是为了保证
 * 建筑不会越过地块边界（生成层已按地块收缩过 footprint）。
 *
 * 双轨说明
 *   权宜：8 种手写参数化轮廓，用合并箱体拼出来
 *   真实做法：体量来自报建 BIM 模型；原型归并只在远景 LOD 使用，
 *     近景应该直接加载逐栋模型（或 footprint + 挤出 + 程序化立面）
 */

import { BoxGeometry, CylinderGeometry } from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * 生成一个底面对齐到指定高程的箱体
 * @param {number} width X 向宽度
 * @param {number} height Y 向高度
 * @param {number} depth Z 向深度
 * @param {number} [x] 中心 X
 * @param {number} [z] 中心 Z
 * @param {number} [bottom] 底面 Y
 */
function box(width, height, depth, x = 0, z = 0, bottom = 0) {
  const geometry = new BoxGeometry(width, height, depth);
  geometry.translate(x, bottom + height / 2, z);
  return geometry;
}

/** 把若干几何体合并成一个（同原型内共用一份几何体） */
const merge = (parts) => mergeGeometries(parts, false);

export const BUILDING_PROTOTYPES = {
  // 单一体量：最常见，靠实例缩放自身表达高矮胖瘦
  block: {
    label: '板式楼',
    create: () => merge([box(1, 1, 1)]),
  },

  // 长板楼 + 端部低附楼
  slab: {
    label: '长板楼',
    create: () => merge([box(1, 1, 1), box(0.2, 0.34, 0.5, 0.4, 0)]),
  },

  // 围合式：四翼围成内院，低层住宅与街区式办公常用
  courtyard: {
    label: '围合式',
    create: () =>
      merge([
        box(1, 0.82, 0.22, 0, 0.39),
        box(1, 0.82, 0.22, 0, -0.39),
        box(0.22, 0.82, 0.56, -0.39, 0),
        box(0.22, 0.82, 0.56, 0.39, 0),
      ]),
  },

  // 裙房 + 塔楼：商业裙房上起一栋主楼
  podium: {
    label: '裙房塔楼',
    create: () => merge([box(1, 0.14, 1), box(0.62, 0.86, 0.62, 0, 0, 0.14)]),
  },

  // 双塔：同一块地上两栋并排塔楼，共享裙房
  twin: {
    label: '双塔',
    create: () =>
      merge([
        box(1, 0.1, 1),
        box(0.36, 0.9, 0.58, -0.3, 0, 0.1),
        box(0.36, 0.9, 0.58, 0.3, 0, 0.1),
      ]),
  },

  // 退台：逐级收分，坡地开发与老式高层常见
  stepped: {
    label: '退台',
    create: () =>
      merge([
        box(1, 0.45, 1),
        box(0.76, 0.3, 0.76, 0, 0, 0.45),
        box(0.52, 0.25, 0.52, 0, 0, 0.75),
      ]),
  },

  // 八棱塔：截面收窄的塔楼，比方块更有体积感
  octagon: {
    label: '八棱塔',
    create: () => {
      const geometry = new CylinderGeometry(0.5, 0.5, 1, 8);
      geometry.translate(0, 0.5, 0);
      return geometry;
    },
  },

  // 顶部收分塔：主体 + 缩进的机器层/冠部
  crown: {
    label: '收分塔',
    create: () => merge([box(1, 0.88, 1), box(0.68, 0.12, 0.68, 0, 0, 0.88)]),
  },
};

/** 原型 id 列表，便于统计与调试 */
export const BUILDING_PROTOTYPE_IDS = Object.keys(BUILDING_PROTOTYPES);
