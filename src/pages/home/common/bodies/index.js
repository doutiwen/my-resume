// 天体工厂：按数据里的 category 选择对应类，新增天体只需加数据
//
// 装配流程：
//   PLANETS(纯数据) --category--> PLANET_CLASS_MAP --> new Ctor(data, ctx) --> planet.build()
// 这样「数据决定是什么、类决定怎么画」，新增行星不必改这里，新增类别才需要登记到映射表。
import { SUN, PLANETS } from '../data/planets.js';
import { Star } from './Star.js';
import { TerrestrialPlanet } from './TerrestrialPlanet.js';
import { GasGiant } from './GasGiant.js';
import { IceGiant } from './IceGiant.js';

// 数据里的 category → 具体类，未登记的类别会直接抛错，便于尽早发现问题
const PLANET_CLASS_MAP = {
  terrestrial: TerrestrialPlanet,
  gasGiant: GasGiant,
  iceGiant: IceGiant,
};

/** 创建恒星（本场景只有太阳） */
export function createStar(ctx) {
  return new Star(SUN, ctx);
}

/** 创建八大行星 */
export function createPlanets(ctx) {
  return PLANETS.map((data) => {
    const Ctor = PLANET_CLASS_MAP[data.category];
    if (!Ctor) throw new Error(`未知行星类别：${data.category}`);
    return new Ctor(data, ctx);
  });
}
