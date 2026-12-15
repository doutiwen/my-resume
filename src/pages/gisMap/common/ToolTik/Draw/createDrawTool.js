/**
 * 绘制工具薄封装
 * 职责：管理「当前激活的工具」与绘制会话的生命周期，与具体引擎无关
 */
import { ToolCode } from './index.types.js';

/**
 * @param {{ kernel: object, layerId?: string }} options
 */
export function createDrawTool(options = {}) {
  const { kernel, layerId } = options;

  let session = null;
  let activeType = null;
  const listeners = [];

  function emit(name, payload) {
    for (const listener of listeners) {
      if (listener.name === name) listener.handler(payload);
    }
  }

  /** 释放当前会话；重复调用安全 */
  function detach() {
    session?.destroy();
    session = null;
    activeType = null;
  }

  return {
    /** 当前激活的绘制类型，未激活时为 null */
    get activeType() {
      return activeType;
    },

    /** 开始绘制；切换类型时会自动结束上一个会话 */
    activate(type) {
      if (!kernel) return;
      detach();

      if (!Object.values(ToolCode).includes(type)) {
        throw new Error(`不支持的绘制类型: ${type}`);
      }

      activeType = type;
      session = kernel.createDrawSession(type, { layerId });
      session.on('complete', (payload) => emit('complete', { type, ...payload }));
      session.activate();
      emit('activate', { type });
    },

    /** 提交当前未完成的草图（结束绘制时调用） */
    finish() {
      return session?.finish?.() ?? 'empty';
    },

    /** 结束绘制 */
    deactivate() {
      if (!session) return;
      detach();
      emit('deactivate', {});
    },

    /** 取消当前未完成的草图，保持工具激活 */
    cancel() {
      session?.cancel();
    },

    /** 订阅 complete / activate / deactivate */
    on(name, handler) {
      const listener = { name, handler };
      listeners.push(listener);
      return () => {
        const index = listeners.indexOf(listener);
        if (index > -1) listeners.splice(index, 1);
      };
    },

    destroy() {
      detach();
      listeners.length = 0;
    },
  };
}
