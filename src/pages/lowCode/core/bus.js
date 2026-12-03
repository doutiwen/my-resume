// 消息总线：代码级订阅 + schema 级 message:<channel> 绑定统一走这里
import { dispatchAction } from './action';
import { channelKeys, normalizeChannel } from './channel';
import { walk } from './tree';

export function createBus({ getStore, getContext }) {
  // 订阅键 -> 处理函数集合
  const listeners = new Map();

  // 组件代码订阅，返回取消订阅函数
  function on(channel, handler) {
    const keys = channelKeys(channel);
    if (!keys.length || typeof handler !== 'function') return () => {};
    const registered = [];
    for (const key of keys) {
      if (!listeners.has(key)) listeners.set(key, new Set());
      listeners.get(key).add(handler);
      registered.push(key);
    }
    return () => {
      for (const key of registered) {
        const set = listeners.get(key);
        if (!set) continue;
        set.delete(handler);
        if (!set.size) listeners.delete(key);
      }
    };
  }

  function emit(channel, payload) {
    const info = normalizeChannel(channel);
    if (!info.valid) return;
    const keys = channelKeys(channel);

    // 1. 代码级订阅者（按订阅键去重，避免 page 两种写法重复触发）
    const notified = new Set();
    for (const key of keys) {
      for (const handler of listeners.get(key) || []) {
        if (notified.has(handler)) continue;
        notified.add(handler);
        try {
          handler(payload);
        } catch (error) {
          getContext()?.logger?.warn?.(`消息处理失败: ${channel}`, error);
        }
      }
    }

    // 2. schema 中监听 message:<channel> 的节点动作
    const store = getStore?.();
    if (!store) return;
    const context = getContext?.();

    // 容器作用域只扫描该子树
    let roots = [store.root];
    if (info.scope === 'container') {
      const container = store.getNode(info.containerId);
      if (!container) {
        context?.logger?.warn?.(`消息容器不存在: ${info.containerId}`);
        return;
      }
      roots = [container];
    }

    const wanted = new Set(keys.map((key) => `message:${key}`));
    const targets = [];
    for (const root of roots) {
      walk(root, (node) => {
        const bindings = (node.events || []).filter((item) => wanted.has(item.on));
        if (bindings.length) targets.push({ node, bindings });
      });
    }

    for (const { node, bindings } of targets) {
      for (const binding of bindings) {
        for (const action of binding.actions || []) {
          dispatchAction(action, node.id, store, context, 1, payload);
        }
      }
    }
  }

  return { on, emit };
}
