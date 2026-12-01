/**
 * Worker 消息协议
 * 约定：主线程与 Worker 之间只传送「纯数据」，不传几何引擎对象
 */

/** 消息类型 */
export const MessageType = {
  // 主线程 → Worker
  INIT: 'init',
  RUN: 'run',
  CANCEL: 'cancel',
  DISPOSE: 'dispose',
  // Worker → 主线程
  READY: 'ready',
  PROGRESS: 'progress',
  RESULT: 'result',
  ERROR: 'error',
  CANCELLED: 'cancelled',
};

/** 主线程 → Worker：初始化数据集（几何只传一次） */
export function createInitMessage(features) {
  return { type: MessageType.INIT, payload: { features: features ?? [] } };
}

/**
 * 主线程 → Worker：执行一条编排
 * source 可选：分段执行时显式指定起始数据，
 * 用于把上一段的中间结果作为下一段的输入；缺省则用 init 传入的数据集
 */
export function createRunMessage(taskId, steps, source) {
  const payload = { steps: steps ?? [] };
  if (source) payload.source = source;
  return { type: MessageType.RUN, taskId, payload };
}

/** 主线程 → Worker：取消任务 */
export function createCancelMessage(taskId) {
  return { type: MessageType.CANCEL, taskId };
}

/** 主线程 → Worker：释放资源 */
export function createDisposeMessage() {
  return { type: MessageType.DISPOSE };
}

/** Worker → 主线程：数据集就绪 */
export function createReadyMessage(payload) {
  return { type: MessageType.READY, payload };
}

/** Worker → 主线程：进度 */
export function createProgressMessage(taskId, event) {
  return { type: MessageType.PROGRESS, taskId, payload: event };
}

/** Worker → 主线程：结果 */
export function createResultMessage(taskId, payload) {
  return { type: MessageType.RESULT, taskId, payload };
}

/** Worker → 主线程：错误 */
export function createErrorMessage(taskId, error) {
  return {
    type: MessageType.ERROR,
    taskId: taskId ?? null,
    payload: { message: error?.message ?? String(error) },
  };
}

/** Worker → 主线程：任务已取消 */
export function createCancelledMessage(taskId) {
  return { type: MessageType.CANCELLED, taskId };
}

/** 规范化错误信息，便于日志与提示 */
export function normalizeError(error) {
  if (!error) return { message: '未知错误' };
  return { message: error.message ?? String(error), name: error.name };
}
