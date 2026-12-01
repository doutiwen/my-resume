/**
 * 分析客户端（主线程侧）
 * 职责：长驻 Worker 的生命周期、任务 id 分配、进度转发、取消与释放
 * Worker 通过 createWorker 注入，便于测试与将来替换线程实现
 */
import { AnalysisAbortError } from '../operators/abort.js';
import {
  MessageType,
  createCancelMessage,
  createDisposeMessage,
  createInitMessage,
  createRunMessage,
} from './protocol.js';

/** 默认 Worker 工厂：Vite 会把这个 URL 形式识别为 worker 入口并单独打包 */
function defaultWorkerFactory() {
  return new Worker(new URL('./analysis.worker.js', import.meta.url), { type: 'module' });
}

/**
 * @param {{ createWorker?: () => any }} options
 */
export function createAnalysisClient(options = {}) {
  const createWorker = options.createWorker ?? defaultWorkerFactory;

  let worker = null;
  /** init 的 Promise，run 会先等它 */
  let initPromise = null;
  let readyResolver = null;
  let readyState = null;

  let taskSeq = 0;
  const tasks = new Map();

  function ensureWorker() {
    if (worker) return worker;
    worker = createWorker();
    // 统一用 onmessage 赋值，测试里可用普通对象模拟
    worker.onmessage = (event) => handleMessage(event?.data ?? event);
    return worker;
  }

  function settle(taskId, action, value) {
    const task = tasks.get(taskId);
    if (!task) return;
    tasks.delete(taskId);
    task.cleanup();
    if (action === 'resolve') task.resolve(value);
    else task.reject(value);
  }

  function handleMessage(message) {
    switch (message?.type) {
      case MessageType.READY:
        readyState = message.payload;
        if (readyResolver) {
          readyResolver.resolve(message.payload);
          readyResolver = null;
        }
        break;
      case MessageType.PROGRESS:
        tasks.get(message.taskId)?.onProgress?.(message.payload);
        break;
      case MessageType.RESULT:
        settle(message.taskId, 'resolve', message.payload);
        break;
      case MessageType.ERROR:
        settle(message.taskId, 'reject', new Error(message.payload?.message ?? '分析失败'));
        break;
      case MessageType.CANCELLED:
        settle(message.taskId, 'reject', new AnalysisAbortError());
        break;
      default:
        break;
    }
  }

  /** 初始化数据集；重复调用返回同一个 Promise */
  function init(features) {
    if (initPromise) return initPromise;

    const w = ensureWorker();
    let resolveFn;
    let rejectFn;
    const promise = new Promise((resolve, reject) => {
      resolveFn = resolve;
      rejectFn = reject;
    });

    initPromise = promise;
    readyResolver = { resolve: resolveFn, reject: rejectFn };
    w.postMessage(createInitMessage(features));
    return promise;
  }

  /**
   * 执行一条编排
   * @param {{ source?: object }} runOptions source 用于分段执行，指定这一段的数据起点
   * @returns {Promise<{kind: 'layer'|'table', data: object}>}
   */
  async function run(steps, runOptions = {}) {
    if (!initPromise) throw new Error('请先调用 init() 初始化数据集');
    await initPromise;

    const w = ensureWorker();
    const taskId = ++taskSeq;
    const { onProgress, signal, source } = runOptions;

    return new Promise((resolve, reject) => {
      const onAbort = () => w.postMessage(createCancelMessage(taskId));
      const task = {
        resolve,
        reject,
        onProgress,
        cleanup: () => signal?.removeEventListener?.('abort', onAbort),
      };
      tasks.set(taskId, task);

      // 提交前就已经取消，直接按取消处理，不占用 Worker
      if (signal?.aborted) {
        tasks.delete(taskId);
        reject(new AnalysisAbortError());
        return;
      }
      signal?.addEventListener?.('abort', onAbort, { once: true });

      w.postMessage(createRunMessage(taskId, steps, source));
    });
  }

  /** 取消指定任务 */
  function cancel(taskId) {
    ensureWorker().postMessage(createCancelMessage(taskId));
  }

  /** 通知 Worker 释放数据后终止线程 */
  function dispose() {
    if (!worker) return;
    worker.postMessage(createDisposeMessage());
    terminate();
  }

  /** 直接终止线程，并拒绝所有未完成任务 */
  function terminate() {
    if (worker) {
      worker.terminate();
      worker = null;
    }
    for (const task of tasks.values()) {
      task.cleanup();
      task.reject(new Error('分析客户端已释放'));
    }
    tasks.clear();
    initPromise = null;
    readyResolver = null;
    readyState = null;
  }

  return {
    init,
    run,
    cancel,
    dispose,
    terminate,
    /** 数据集就绪信息 */
    get ready() {
      return readyState;
    },
    /** 尚未完成的任务数 */
    get pendingTasks() {
      return tasks.size;
    },
  };
}
