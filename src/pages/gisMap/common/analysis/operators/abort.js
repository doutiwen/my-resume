/**
 * 取消支持
 * Worker 无法被抢占式中断，因此取消是协作式的：
 * 算子在遍历要素的粒度上调用检查函数，命中后抛出统一的取消错误
 */

export class AnalysisAbortError extends Error {
  constructor(message = '分析已取消') {
    super(message);
    this.name = 'AnalysisAbortError';
  }
}

/** 命中取消信号时抛出；未传信号则直接返回 */
export function throwIfAborted(signal) {
  if (signal && signal.aborted) throw new AnalysisAbortError();
}
