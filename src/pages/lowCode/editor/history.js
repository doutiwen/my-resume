// 命令式历史：每次改动是一条可逆命令，连续输入自动合并
import { reactive } from 'vue';

export class History {
  constructor({ limit = 60 } = {}) {
    this.past = [];
    this.future = [];
    this.limit = limit;
    // 用响应式计数驱动工具栏按钮状态
    this.meta = reactive({ undoCount: 0, redoCount: 0 });
  }

  sync() {
    this.meta.undoCount = this.past.length;
    this.meta.redoCount = this.future.length;
  }

  canUndo() {
    return this.past.length > 0;
  }

  canRedo() {
    return this.future.length > 0;
  }

  // 执行并记录：调用方只需描述 redo/undo
  execute(command) {
    command.redo();
    this.record(command);
  }

  /**
   * 记录命令
   * 同一 mergeKey 在 600ms 内连续修改（如连续输入）合并为一条历史
   */
  record(command) {
    const last = this.past[this.past.length - 1];
    const now = Date.now();
    if (
      last &&
      command.mergeKey &&
      last.mergeKey === command.mergeKey &&
      now - last.at < 600
    ) {
      // 保留最早的 undo，只更新 redo，保证一次撤销回到最初状态
      last.redo = command.redo;
      last.at = now;
    } else {
      command.at = now;
      this.past.push(command);
      if (this.past.length > this.limit) this.past.shift();
    }
    this.future = [];
    this.sync();
  }

  undo() {
    const command = this.past.pop();
    if (!command) return null;
    command.undo();
    this.future.push(command);
    this.sync();
    return command;
  }

  redo() {
    const command = this.future.pop();
    if (!command) return null;
    command.redo();
    this.past.push(command);
    this.sync();
    return command;
  }

  /**
   * 跳到指定历史位置
   * index 表示保留多少条已执行命令：0 为初始状态，past.length 为最新状态
   */
  jumpTo(index) {
    const total = this.past.length + this.future.length;
    const target = Math.max(0, Math.min(Math.trunc(Number(index) || 0), total));
    while (this.past.length > target && this.canUndo()) this.undo();
    while (this.past.length < target && this.canRedo()) this.redo();
  }

  clear() {
    this.past = [];
    this.future = [];
    this.sync();
  }
}
