/**
 * 城市生成 Worker
 *
 * 只做一件事：按 (seed, tileId) 生成一份城市快照并发回主线程。
 * 渲染、交互与 three.js 全部留在主线程 —— Worker 里没有任何 DOM/GPU 依赖，
 * 所以生成耗时（当前约 200~400ms）不会阻塞拖拽与动画。
 *
 * 传输策略：
 *   高度场与河道距离场是最大的三块数据（各 1~2MB），
 *   用 transfer 列表零拷贝移交，避免结构化克隆时再复制一遍。
 */

import { createCityDataSource } from '../data/dataSource.js';
import { serializeCity, collectTransferables } from '../data/cityTransport.js';

self.onmessage = (event) => {
  const { id, seed, tileId, options } = event.data || {};

  try {
    const dataSource = createCityDataSource({ seed, ...(options || {}) });
    const city = dataSource.generateTile({ tileId });
    const payload = serializeCity(city);

    self.postMessage({ id, ok: true, payload }, collectTransferables(payload));
  } catch (error) {
    self.postMessage({
      id,
      ok: false,
      error: error?.message || String(error),
    });
  }
};
