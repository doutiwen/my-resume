/**
 * 城市数据的序列化 / 反序列化（Worker 通信用）
 *
 * 为什么不能直接 postMessage(city)：
 *   city.terrain / riverField / river.waterLevel 都带闭包采样函数
 *   （sampleHeight / sampleDistance / sampleLevel），结构化克隆无法传递函数，
 *   直接发会抛 DataCloneError。
 *
 * 做法：只传"纯数据"（高度栅格、距离场栅格、水位表），
 * 主线程用同一批工厂函数重建采样器：
 *   · createTerrainField    —— generator/terrain.js
 *   · createRiverField      —— generator/hydrology.js
 *   · createWaterLevelProfile —— generator/hydrology.js
 * 两条执行路径共用同一份采样实现，所以结果逐位一致，不存在"主线程与
 * Worker 各算一套、边界对不上"的风险。
 *
 * suitability 不传出：它只在生成期给路网用（判坡度/水面），
 * 渲染与交互阶段没有任何消费者。
 */

import { createTerrainField } from '../generator/terrain.js';
import { createRiverField, createWaterLevelProfile } from '../generator/hydrology.js';

/**
 * @param {object} city dataSource.generateTile() 的产物
 * @returns {object} 只含可结构化克隆数据的城市快照
 */
export function serializeCity(city) {
  const { terrain, rivers, riverField, suitability, ...rest } = city;

  return {
    ...rest,
    terrain: {
      params: terrain.params,
      seed: terrain.seed,
      heights: terrain.heights,
    },
    rivers: rivers.map((river) => ({
      ...river,
      waterLevel: river.waterLevel
        ? {
            samples: river.waterLevel.samples,
            levels: river.waterLevel.levels,
            source: river.waterLevel.source,
          }
        : null,
    })),
    riverField: riverField
      ? {
          resolution: riverField.resolution,
          cell: riverField.cell,
          halfSize: riverField.halfSize,
          dist: riverField.dist,
          along: riverField.along,
        }
      : null,
  };
}

/**
 * 把 Worker 发回的快照还原成带采样函数的城市对象
 * @param {object} payload serializeCity 的产物
 * @returns {object} 与 dataSource.generateTile() 结构一致的城市对象
 */
export function hydrateCity(payload) {
  const terrain = createTerrainField({
    heights: payload.terrain.heights,
    params: payload.terrain.params,
    seed: payload.terrain.seed,
  });

  const rivers = payload.rivers.map((river) => ({
    ...river,
    waterLevel: river.waterLevel ? createWaterLevelProfile(river.waterLevel) : null,
  }));

  const riverField = payload.riverField ? createRiverField(payload.riverField) : null;

  return {
    ...payload,
    terrain,
    rivers,
    riverField,
  };
}

/**
 * 需要随消息转移（零拷贝）的 ArrayBuffer 列表
 * 转以后 Worker 侧的这些数组会失效，因此只在一份一次性快照上使用
 */
export function collectTransferables(payload) {
  const buffers = [payload.terrain.heights.buffer];
  if (payload.riverField) {
    buffers.push(payload.riverField.dist.buffer, payload.riverField.along.buffer);
  }
  return buffers;
}
