// 节点数据解析：静态值、表达式、HTTP 三种来源统一出口
import { pickData } from './datasource';

// 同一份请求（地址 / 方法 / 参数 / 请求头 / 取值路径）在页面内共用一个 Promise
// 30 秒后过期，避免后端数据变化后一直拿到旧结果
const HTTP_CACHE_TTL = 30000;

function httpKey(binding) {
  return JSON.stringify([
    binding.url || '',
    binding.method || 'GET',
    binding.params || {},
    binding.headers || {},
    binding.pick || '',
  ]);
}

function requestOnce(binding, ctx, cache, key) {
  const task = (async () => {
    const data = await ctx.request({
      url: binding.url,
      method: binding.method || 'GET',
      params: binding.params,
      headers: binding.headers,
    });
    // 接口常把业务数据包在 data 里，取值路径让 sources 直接指向那一层
    return { status: 'success', data: pickData(data, binding.pick) };
  })().catch((error) => {
    // 失败不进缓存，下次渲染或手动刷新还能重试
    if (cache) cache.delete(key);
    throw error;
  });
  if (cache) cache.set(key, { at: Date.now(), task });
  return task;
}

/**
 * options.force 为 true 时跳过缓存（组件手动刷新用）
 * ctx.requestCache 由 createContext 注入，未注入时退化为每次都请求
 */
export async function resolveNodeData(binding, ctx, scope = {}, options = {}) {
  if (!binding) return { status: 'idle', data: null };

  if (binding.kind === 'static') {
    return { status: 'success', data: binding.value };
  }

  if (binding.kind === 'expr') {
    return { status: 'success', data: ctx.evaluate(binding.expr, scope) };
  }

  if (binding.kind === 'http') {
    if (!binding.url) throw new Error('数据源缺少接口地址');
    const cache = ctx?.requestCache;
    const key = httpKey(binding);
    const hit = cache?.get(key);
    if (hit && !options.force && Date.now() - hit.at < HTTP_CACHE_TTL) return hit.task;
    return requestOnce(binding, ctx, cache, key);
  }

  return { status: 'idle', data: null };
}
