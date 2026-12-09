/**
 * 水系数据供给：程序化河道
 *
 * 双轨说明
 *   本实现是【权宜之计】。
 *   真实项目做法：从水系矢量数据读取河道中心线与河岸边界，
 *      - 天地图水系图层（1:2000 ~ 1:10000）
 *      - OSM 的 waterway=river / natural=water
 *      - 水利部门「水利一张图」或规划蓝线（法定水系保护线）
 *   切换点：dataSource.js 中的 waterwayProvider
 */

import { createRiver } from '../../generator/hydrology.js';
import { deriveSeed } from '../../generator/prng.js';

export function createWaterwayProceduralProvider() {
  return {
    id: 'waterway-procedural',
    label: '程序化河道（权宜）',
    realWorldNote: '真实项目读取水系矢量（天地图 / OSM / 规划蓝线），河道走向与宽度来自实测数据',

    /**
     * @param {object} options
     * @param {number} options.halfSize 世界半径
     * @param {number} options.seed 主种子
     * @param {object} [options.riverParams] 河道参数覆盖
     * @param {string} [options.tileId] 分块标识，参与种子派生
     * @returns {Array} 河道数组
     */
    getWaterways({ halfSize, seed, riverParams, tileId = 'tile-0' }) {
      // 由 (主种子, 分块标识) 派生，保证同一分块每次结果一致
      const riverSeed = deriveSeed(seed, `river:${tileId}`);
      return [createRiver({ halfSize, seed: riverSeed, params: riverParams })];
    },
  };
}
