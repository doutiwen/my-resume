// 事件日志：记录动作派发与消息流向，供面板展示
import { shallowReactive } from 'vue';

const MAX_ITEMS = 200;

// 日志是"每次动作都要写一行"的高频路径。
// 如果直接把 200 条的数组做成深层响应式，unshift 要逐项触发代理，
// 实测占一次动作派发的一半耗时；这里改成：
// 普通数组负责累积（不进代理），浅层响应式只持有最新快照，一次写入只触发一次更新。
let buffer = [];
export const eventLog = shallowReactive({ items: [] });

// 追加一条日志（最新的在最前）
export function pushLog(entry) {
  const next = [{ at: Date.now(), ...entry }, ...buffer];
  if (next.length > MAX_ITEMS) next.length = MAX_ITEMS;
  buffer = next;
  eventLog.items = next;
}

export function clearLog() {
  buffer = [];
  eventLog.items = buffer;
}
