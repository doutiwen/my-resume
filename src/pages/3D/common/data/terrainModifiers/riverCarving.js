/**
 * 地形修改器：开挖河谷
 *
 * 双轨说明
 *   本实现是【权宜之计】，只在程序化地形上挂载。
 *   真实项目里地形本身就带河谷，不需要开挖，此时挂载 noop.js。
 *
 * 关键顺序：先用「原始地形」沿中心线采样、单调化得到水位曲线，
 * 再按水位把河谷挖下去。顺序反了水面高程就是错的。
 */

import { buildRiverField, buildWaterLevelProfile, riverBedProfile } from '../../generator/hydrology.js';
import { withHeights } from '../../generator/terrain.js';

export function createRiverCarvingModifier() {
  return {
    id: 'river-carving',
    label: '开挖河谷（权宜）',
    realWorldNote: '真实 DEM 自带河谷，无需开挖；本修改器在真实数据路径下不挂载',

    /**
     * @param {object} heightField 原始地形
     * @param {object} context
     * @param {Array} context.rivers 河道数组
     * @returns {{heightField:object, rivers:Array, riverField:object}}
     */
    apply(heightField, { rivers }) {
      const { halfSize, resolution } = heightField;

      // 1. 距离场：整条河道只建一次。
      //    它同时给出两件东西，下游地形开挖与水面生成都从这里取：
      //      sampleDistance(x,z) —— 该点到河道中心线的水平距离，决定横断面形态
      //      sampleAlong(x,z)    —— 该点最接近中心线的位置参数 t，用来查水位
      const riverField = buildRiverField({ rivers, halfSize, resolution });

      // 2. 用"开挖前"的地形推导沿程水位。
      //    顺序不能反：如果先挖再取水位，水面会跟着挖过的深槽一起下沉，
      //    得到一组自洽但完全错误的高程（河床永远挖不深、坡降也失真）。
      const riversWithLevel = rivers.map((river) => ({
        ...river,
        waterLevel: buildWaterLevelProfile({ river, terrain: heightField }),
      }));

      // 3. 逐顶点下切
      //    说明：当前仅支持单条主河道。多河道需要为每条河独立建距离场并取最近者，
      //    属于后续扩展点，先在此标注。
      const mainRiver = riversWithLevel[0];
      const heights = heightField.heights;
      const carved = new Float32Array(heights.length);

      for (let j = 0; j < resolution; j++) {
        const z = -halfSize + j * heightField.spacing;
        const rowBase = j * resolution;

        for (let i = 0; i < resolution; i++) {
          const x = -halfSize + i * heightField.spacing;
          const idx = rowBase + i;
          const original = heights[idx];

          // 用距离场做一次早退：河谷之外的绝大多数顶点直接跳过，
          // 避免对全图做剖面计算
          const distance = riverField.sampleDistance(x, z);
          if (distance > mainRiver.valleyWidth) {
            carved[idx] = original;
            continue;
          }

          // 找到该点对应的沿程位置，查出此处的同一份水面高程，
          // 保证「挖出来的河床」和「铺上去的水面」用的是同一个高程基准
          const t = riverField.sampleAlong(x, z);
          const waterY = mainRiver.waterLevel.sampleLevel(t);
          carved[idx] = riverBedProfile(distance, original, waterY, mainRiver);
        }
      }

      return {
        heightField: withHeights(heightField, carved),
        rivers: riversWithLevel,
        riverField,
      };
    },
  };
}
