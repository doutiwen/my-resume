/**
 * Worker 入口（薄壳）
 * 只负责把 postMessage 接进来，全部逻辑在 createWorkerHandler 里，便于单测
 */
import { createWorkerHandler } from './createWorkerHandler.js';

const handler = createWorkerHandler({
  postMessage: (message) => self.postMessage(message),
});

self.onmessage = (event) => {
  handler.handle(event.data);
};
