// 组件加载器：带缓存与超时，失败只影响当前节点
import { markRaw } from 'vue';

const cache = new Map();

// 兼容默认导出与具名导出
function pickComponent(module) {
  return module?.default || module;
}

/**
 * 加载组件实现
 * 结果做 markRaw，避免 Vue 对组件对象做深层代理
 */
export function loadWidget(type, manifest, timeout = 8000) {
  if (cache.has(type)) return cache.get(type);

  let timer = null;
  const timeoutTask = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`组件加载超时: ${type}`));
    }, timeout);
  });

  const task = Promise.race([
    Promise.resolve().then(() => manifest.loader()),
    timeoutTask,
  ])
    .then((module) => markRaw(pickComponent(module)))
    .catch((error) => {
      // 失败不缓存，允许下次重试
      cache.delete(type);
      throw error;
    })
    .finally(() => {
      if (timer) clearTimeout(timer);
    });

  cache.set(type, task);
  return task;
}

// 清空缓存（热更新或切换组件库时使用）
export function clearWidgetCache() {
  cache.clear();
}
