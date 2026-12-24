// 运行时上下文：组件只依赖这个接口，不依赖任何平台单例
import { reactive } from 'vue';
import { MODE } from './constants';
import { evaluate as evaluateExpression, resolveTemplate } from './expression';

// 默认日志实现，统一前缀便于过滤
const defaultLogger = {
  warn(message, error) {
    console.warn(`[lc] ${message}`, error ?? '');
  },
  error(message, error) {
    console.error(`[lc] ${message}`, error ?? '');
  },
};

// 按 a.b[0].c 形式读取路径值，读不到返回 undefined
export function getByPath(scope, path) {
  if (!scope || !path) return undefined;
  const segments = String(path)
    .replace(/\[(\d+)\]/g, '.$1')
    .split('.')
    .filter(Boolean);
  let current = scope;
  for (const segment of segments) {
    if (current == null) return undefined;
    current = current[segment];
  }
  return current;
}

/**
 * 创建运行时上下文
 * options: { env, theme, request, action, logger, state, sources, bus, setState }
 */
export function createContext(options = {}) {
  const {
    env = MODE.EDIT,
    theme = 'light',
    request,
    action,
    logger = defaultLogger,
    state,
    sources,
    bus,
    setState,
  } = options;

  // 页面级共享状态与数据源结果，编辑器与预览页各自注入
  const pageState = state || reactive({});
  const pageSources = sources || reactive({});
  // 页面级请求缓存：多个节点复用同一份数据源时只打一次接口
  const requestCache = new Map();

  // 所有表达式默认都能读到 state / sources
  const withScope = (scope) => ({ state: pageState, sources: pageSources, ...(scope || {}) });

  return {
    env,
    theme,
    state: pageState,
    sources: pageSources,
    bus: bus || null,
    // 相同的 HTTP 数据源配置共用一次请求，组件刷新时可用 force 绕过
    requestCache,
    // 文本插值
    expr: (template, scope) => resolveTemplate(template, withScope(scope)),
    // 条件求值：解析失败只告警，不阻断渲染
    evaluate(expression, scope) {
      try {
        return evaluateExpression(expression, withScope(scope));
      } catch (error) {
        logger.warn(`表达式解析失败: ${expression}`, error);
        return undefined;
      }
    },
    // 写入页面状态
    setState(patch) {
      if (typeof setState === 'function') {
        setState(patch);
        return;
      }
      if (patch && typeof patch === 'object') Object.assign(pageState, patch);
    },
    // 读取已解析的数据源结果
    getNodeData(name) {
      return pageSources?.[name];
    },
    // 网络能力由宿主注入，内核不关心实现
    request: request || (() => Promise.reject(new Error('[lc] 未注入 request 能力'))),
    // 动作派发由内核注入
    action: action || (() => {}),
    logger,
  };
}
