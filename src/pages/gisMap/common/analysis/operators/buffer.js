/**
 * 缓冲算子
 * 对 Layer 中每个要素做测地缓冲，输出新的 Layer
 */
import { geodesicBuffer } from '../geo/geodesic.js';
import { throwIfAborted } from './abort.js';
import { createLayer, toLayer } from './layer.js';

/**
 * @param {object} input Layer / Dataset / 要素数组 / 单个几何
 * @param {{ distance: number, segments?: number, tolerance?: number }} params
 * @param {{ signal?: AbortSignal }} context
 */
export function bufferOperator(input, params = {}, context = {}) {
  const layer = toLayer(input);
  const distance = params.distance ?? 0;
  const segments = params.segments ?? 64;
  const tolerance = params.tolerance;

  const features = [];
  for (const feature of layer.features) {
    throwIfAborted(context.signal);
    const geometry = geodesicBuffer(feature.geometry, distance, { segments, tolerance });
    if (!geometry) continue;

    features.push({
      id: feature.id,
      geometry,
      // 保留原始属性并记录缓冲距离，便于后续分组与展示
      properties: { ...feature.properties, bufferDistance: distance },
    });
  }

  return createLayer(features);
}
