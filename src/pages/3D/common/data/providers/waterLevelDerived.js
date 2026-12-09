/**
 * 水位数据供给：由地形推导沿程水位曲线
 *
 * 双轨说明
 *   本实现是【权宜之计】。
 *   真实项目做法：水位来自水文数据，不由地形反推：
 *      - 常水位 / 枯水位 / 设计洪水位（水利部门）
 *      - 水文站实测水位序列
 *   水位并不是「随便调一个数」，它关系到防洪与淹没分析，算错要担责。
 *   切换点：dataSource.js 中的 waterLevelProvider
 */

import { buildWaterLevelProfile } from '../../generator/hydrology.js';

export function createWaterLevelDerivedProvider() {
  return {
    id: 'water-level-derived',
    label: '由地形推导水位（权宜）',
    realWorldNote: '真实项目水位来自水文站或设计洪水位，且必须单调不升，否则会出现水往高处流',

    /**
     * @param {object} options
     * @param {object} options.river 河道（含 centerline 与参数）
     * @param {object} options.terrain 已开挖后的地形
     */
    getLevelProfile({ river, terrain }) {
      return buildWaterLevelProfile({ river, terrain });
    },
  };
}
