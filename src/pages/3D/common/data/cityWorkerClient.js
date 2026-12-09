/**
 * 城市生成 Worker 客户端
 *
 * 对外只暴露一个 generateCity()，调用方不需要知道数据是 Worker 生成还是主线程兜底生成的。
 * 兜底路径很重要：Worker 构造失败（老浏览器、被 CSP 拦截、file:// 预览）
 * 时不能让整个页面挂掉，降级成主线程同步生成即可。
 */

import { hydrateCity } from './cityTransport.js';
import { createCityDataSource } from './dataSource.js';

let worker = null;
let sequence = 0;
const pending = new Map();

/** 懒创建 Worker：只有第一次生成时才付出创建成本 */
function ensureWorker() {
  if (worker) return worker;

  worker = new Worker(new URL('../worker/cityWorker.js', import.meta.url), {
    type: 'module',
  });

  worker.onmessage = (event) => {
    const { id, ok, payload, error } = event.data || {};
    const task = pending.get(id);
    if (!task) return;
    pending.delete(id);

    if (ok) {
      try {
        task.resolve(hydrateCity(payload));
      } catch (hydrateError) {
        task.reject(hydrateError);
      }
    } else {
      task.reject(new Error(error || 'Worker 生成失败'));
    }
  };

  worker.onerror = (event) => {
    const error = new Error(event?.message || 'Worker 运行时错误');
    for (const task of pending.values()) task.reject(error);
    pending.clear();
    // 出错后销毁，下次调用会重新创建
    terminateCityWorker();
  };

  return worker;
}

/**
 * 生成一个城市分块。优先走 Worker，失败时回退主线程。
 *
 * @param {object} options
 * @param {number} options.seed 主种子
 * @param {string} [options.tileId] 分块标识
 * @param {object} [options.options] 传给 createCityDataSource 的参数覆盖
 * @returns {Promise<object>} 带采样函数的城市对象
 */
export async function generateCity({ seed, tileId = 'tile-0', options = {} } = {}) {
  try {
    const payload = await generateInWorker({ seed, tileId, options });
    return payload;
  } catch (error) {
    console.warn('[3D] Worker 生成失败，回退主线程：', error);
    const dataSource = createCityDataSource({ seed, ...options });
    return dataSource.generateTile({ tileId });
  }
}

function generateInWorker({ seed, tileId, options }) {
  return new Promise((resolve, reject) => {
    let instance;
    try {
      instance = ensureWorker();
    } catch (error) {
      reject(error);
      return;
    }

    const id = ++sequence;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error('Worker 生成超时'));
    }, 20000);

    pending.set(id, {
      resolve: (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      reject: (error) => {
        clearTimeout(timer);
        reject(error);
      },
    });

    instance.postMessage({ id, seed, tileId, options });
  });
}

/** 页面卸载时释放 Worker，避免后台线程残留 */
export function disposeCityWorker() {
  terminateCityWorker();
}

function terminateCityWorker() {
  if (worker) {
    worker.terminate();
    worker = null;
  }
  for (const task of pending.values()) {
    task.reject(new Error('Worker 已销毁'));
  }
  pending.clear();
}
