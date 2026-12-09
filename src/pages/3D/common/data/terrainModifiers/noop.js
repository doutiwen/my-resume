/**
 * 地形修改器：不修改地形
 *
 * 双轨说明
 *   真实数据路径下挂载本修改器：DEM 本身已经带有河谷，
 *   不需要也不应该再按剖面函数挖一遍。
 *
 * 由于不做开挖，水位与距离场都不会产出，dataSource 会转而调用
 * waterLevelProvider 获取外部给定水位。
 */

export function createNoopTerrainModifier() {
  return {
    id: 'noop',
    label: '不修改地形（真实数据）',
    realWorldNote: '真实 DEM 自带河谷，直接读取即可',

    apply(heightField) {
      return { heightField, rivers: null, riverField: null };
    },
  };
}
