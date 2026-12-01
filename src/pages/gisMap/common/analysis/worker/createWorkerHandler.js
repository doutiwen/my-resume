/**
 * Worker 侧处理逻辑
 * 刻意与真正的 Worker 入口分离：这里只依赖注入的 postMessage，
 * 因此可以脱离 Worker 环境直接单测，也便于将来换线程实现
 */
import { createDataset } from '../operators/dataset.js';
import { createLayer, toLayer } from '../operators/layer.js';
import { runPipeline } from '../operators/pipeline.js';
import { AnalysisAbortError } from '../operators/abort.js';
import {
  MessageType,
  createCancelledMessage,
  createErrorMessage,
  createProgressMessage,
  createReadyMessage,
  createResultMessage,
} from './protocol.js';

/**
 * Worker 内必须用宏任务让出，否则 cancel 消息永远排不到
 * 微任务 yield（Promise.resolve）不会让 message 事件插队
 */
const macroTaskYield = () => new Promise((resolve) => setTimeout(resolve, 0));

/** 结果序列化：区分图层与统计表，避免主线程猜结构 */
function serializeResult(value) {
  if (value && Array.isArray(value.rows)) {
    return { kind: 'table', data: value };
  }
  return {
    kind: 'layer',
    data: {
      features: value?.features ?? [],
      count: value?.count ?? 0,
      bbox: value?.bbox ?? [0, 0, 0, 0],
    },
  };
}

/**
 * 创建 Worker 处理器
 * @param {{ postMessage: Function, createAbortController?: Function, yieldFn?: Function }} options
 */
export function createWorkerHandler(options = {}) {
  const postMessage = options.postMessage ?? (() => {});
  const createAbortController = options.createAbortController ?? (() => new AbortController());
  const yieldFn = options.yieldFn ?? macroTaskYield;

  let dataset = null;
  let currentTask = null;

  function handleInit(payload) {
    dataset = createDataset(payload?.features ?? []);
    postMessage(
      createReadyMessage({
        size: dataset.size,
        bbox: dataset.bbox,
        indexKind: dataset.indexKind,
        invalid: dataset.invalid,
      })
    );
  }

  async function handleRun(taskId, payload) {
    // 一次只跑一个任务：并发提交直接拒绝，避免进度与取消互相串台
    if (currentTask) {
      postMessage(createErrorMessage(taskId, new Error('已有任务正在执行')));
      return;
    }

    const controller = createAbortController();
    currentTask = { taskId, controller };

    try {
      // payload.source 用于分段执行：把上一段的结果作为这一段的起点
      const source = payload?.source ? toLayer(payload.source) : (dataset ?? createLayer([]));
      const result = await runPipeline({
        source,
        steps: payload?.steps ?? [],
        signal: controller.signal,
        yieldFn,
        onProgress: (event) => postMessage(createProgressMessage(taskId, event)),
      });
      postMessage(createResultMessage(taskId, serializeResult(result)));
    } catch (error) {
      if (error instanceof AnalysisAbortError || error?.name === 'AnalysisAbortError') {
        postMessage(createCancelledMessage(taskId));
      } else {
        postMessage(createErrorMessage(taskId, error));
      }
    } finally {
      currentTask = null;
    }
  }

  return {
    /** 当前数据集，便于测试断言 */
    get dataset() {
      return dataset;
    },
    /** 是否有任务在执行 */
    get busy() {
      return Boolean(currentTask);
    },

    /** 统一入口：分发一条消息 */
    handle(message) {
      const type = message?.type;

      switch (type) {
        case MessageType.INIT:
          handleInit(message.payload);
          return Promise.resolve();
        case MessageType.RUN:
          return handleRun(message.taskId, message.payload);
        case MessageType.CANCEL:
          if (currentTask && currentTask.taskId === message.taskId) {
            currentTask.controller.abort();
          }
          return Promise.resolve();
        case MessageType.DISPOSE:
          if (currentTask) currentTask.controller.abort();
          dataset = null;
          return Promise.resolve();
        default:
          postMessage(createErrorMessage(message?.taskId, new Error(`未知消息类型: ${type}`)));
          return Promise.resolve();
      }
    },
  };
}
