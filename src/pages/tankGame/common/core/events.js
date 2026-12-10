// 极简事件队列：系统只负责写，Game/HUD 在帧末统一读
export class EventQueue {
  constructor() {
    this.queues = new Map();
  }

  emit(type, payload) {
    let queue = this.queues.get(type);
    if (!queue) {
      queue = [];
      this.queues.set(type, queue);
    }
    queue.push(payload);
  }

  drain(type) {
    const queue = this.queues.get(type);
    if (!queue || queue.length === 0) return [];
    this.queues.set(type, []);
    return queue;
  }

  clear() {
    this.queues.clear();
  }
}
