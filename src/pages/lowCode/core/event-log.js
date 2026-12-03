// 事件日志：记录动作派发与消息流向，供面板展示
import { reactive } from 'vue';

const MAX_ITEMS = 200;

export const eventLog = reactive({
  items: [],
});

// 追加一条日志（最新的在最前）
export function pushLog(entry) {
  eventLog.items.unshift({ at: Date.now(), ...entry });
  if (eventLog.items.length > MAX_ITEMS) eventLog.items.length = MAX_ITEMS;
}

export function clearLog() {
  eventLog.items = [];
}
