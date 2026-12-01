/**
 * 算子编排
 * 一条分析任务就是一串算子；进度与取消在这一层统一处理，
 * 算子本身不需要知道自己在链条里的位置
 */
import { throwIfAborted } from './abort.js';
import { toLayer } from './layer.js';
import { bufferOperator } from './buffer.js';
import { queryOperator } from './query.js';
import { overlayOperator } from './overlay.js';
import { aggregateOperator } from './aggregate.js';

const OPERATORS = {
  buffer: bufferOperator,
  query: queryOperator,
  overlay: overlayOperator,
  aggregate: aggregateOperator,
};

/** 单步执行，便于测试与按需调用 */
export function applyOperator(op, input, params = {}, context = {}) {
  const operator = OPERATORS[op];
  if (!operator) throw new Error(`未知算子: ${op}`);
  return operator(input, params, context);
}

/**
 * 执行编排
 * @param {{
 *   source?: object,                 // 起始数据：Dataset / Layer / 要素数组 / 单个几何
 *   steps: Array<{ op: string, params?: object }>,
 *   onProgress?: (event: object) => void,
 *   signal?: AbortSignal,
 *   yieldFn?: () => Promise<void>   // 步骤间让出方式，Worker 场景需传宏任务 yield
 * }} options
 * @returns {Promise<object>} 最后一个算子的结果
 */
export async function runPipeline(options = {}) {
  const { source, steps = [], onProgress, signal, yieldFn } = options;
  const total = steps.length;
  const context = { signal, throwIfAborted: () => throwIfAborted(signal) };
  // 默认让出微任务即可；Worker 中必须用宏任务，否则收不到 cancel 消息
  const yieldToEventLoop = yieldFn ?? (() => Promise.resolve());

  let value = toLayer(source);
  onProgress?.({ phase: 'start', step: 0, total, percent: 0, op: null });

  for (let i = 0; i < total; i += 1) {
    throwIfAborted(signal);

    const step = steps[i] || {};
    const operator = OPERATORS[step.op];
    if (!operator) throw new Error(`未知算子: ${step.op}`);

    onProgress?.({
      phase: 'step',
      step: i,
      total,
      op: step.op,
      percent: total ? Math.round((i / total) * 100) : 100,
    });

    value = operator(value, step.params ?? {}, context);

    // 每步之间让出线程，长链条不至于把页面卡死
    await yieldToEventLoop();
  }

  onProgress?.({ phase: 'done', step: total, total, percent: 100, op: null });
  return value;
}
