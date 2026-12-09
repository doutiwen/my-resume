/**
 * 地形数据供给：程序化噪声地形
 *
 * 双轨说明
 *   本实现是【权宜之计】。
 *   真实项目做法：从 DEM(DTM) 栅格或地形瓦片服务读取高程，
 *      - 国内公开数据：天地图 DEM、30m 级 SRTM / ASTER / Copernicus
 *      - 高精度：省级 1:10000 DEM（约 5m）或倾斜摄影生成的 DTM
 *      - 注意必须用 DTM 而不是 DSM，DSM 含建筑屋顶，会把屋顶当地面
 *   切换点：dataSource.js 中的 terrainProvider
 */

import { createTerrain } from '../../generator/terrain.js';

export function createTerrainProceduralProvider() {
  return {
    id: 'terrain-procedural',
    label: '程序化噪声地形（权宜）',
    realWorldNote:
      '真实项目读取 DEM(DTM) 栅格；30m 公开数据在 2km 尺度下仅 66×66 顶点，做不出河谷细节',

    /**
     * @param {object} options 透传给 createTerrain 的地形参数（含 halfSize / resolution / seed）
     */
    getHeightField(options) {
      return createTerrain(options);
    },
  };
}
