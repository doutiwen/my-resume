// 动作派发：把交互意图翻译成文档变更、状态写入或消息，组件永远不直接改 schema
import { OP } from './constants';
import { channelKeys, normalizeChannel } from './channel';
import { pushLog } from './event-log';
import { resolveTemplate } from './expression';
import { findNode, walk } from './tree';

// 防止消息互相触发形成死循环
const MAX_DEPTH = 8;

/**
 * 派发单个动作
 * op: { type, target?, payload? }
 * eventPayload: 触发本次动作的事件携带数据（消息值等）
 * localScope: 循环体的局部变量（item/index），让动作参数能读到当前这一份数据
 */
export function dispatchAction(
  op,
  sourceId,
  store,
  context,
  depth = 0,
  eventPayload = null,
  localScope = null,
) {
  if (!op || !op.type) return;
  if (depth > MAX_DEPTH) {
    context?.logger?.warn?.('动作嵌套过深，已中止', op);
    pushLog({ kind: 'warn', label: '动作嵌套过深', from: sourceId });
    return;
  }

  // 动作参数支持 {{ }} 取值：可读消息数据、页面状态、数据源与循环局部变量
  const scope = {
    event: eventPayload || {},
    state: context?.state || {},
    sources: context?.sources || {},
    ...(localScope || {}),
  };

  switch (op.type) {
    case OP.SET_PROPS: {
      const targetId = op.target || sourceId;
      const payload = {};
      for (const [key, value] of Object.entries(op.payload || {})) {
        payload[key] = resolveTemplate(value, scope);
      }
      store.commit((doc) => {
        const node = findNode(doc, targetId)?.node;
        if (!node) return [];
        node.props = { ...node.props, ...payload };
        return [targetId];
      });
      pushLog({ kind: 'action', label: '修改属性', from: sourceId, target: targetId });
      break;
    }
    // 写入页面状态：兄弟组件通过 {{ state.x }} 读取
    case OP.SET_STATE: {
      const payload = {};
      for (const [key, value] of Object.entries(op.payload || {})) {
        payload[key] = resolveTemplate(value, scope);
      }
      context?.setState?.(payload);
      pushLog({ kind: 'action', label: '写入状态', from: sourceId, target: Object.keys(payload).join(',') });
      break;
    }
    case OP.NAVIGATE: {
      const to = resolveTemplate(op.payload?.to, scope);
      if (to) window.location.assign(to);
      pushLog({ kind: 'action', label: '跳转', from: sourceId, target: String(to) });
      break;
    }
    // 切换多页容器：只改 activeKey，页面内容仍由同一份文档承载
    case OP.SWITCH_PAGE: {
      const targetId = op.target || sourceId;
      const page = resolveTemplate(op.payload?.page, scope);
      if (!page) {
        context?.logger?.warn?.('switchPage 动作缺少页面 key');
        break;
      }
      let switched = false;
      store.commit((doc) => {
        const node = findNode(doc, targetId)?.node;
        if (!node) return [];
        node.props = { ...node.props, activeKey: String(page) };
        switched = true;
        return [targetId];
      });
      if (!switched) {
        context?.logger?.warn?.(`switchPage 目标节点不存在: ${targetId}`);
        break;
      }
      pushLog({ kind: 'action', label: '切换页面', from: sourceId, target: `${targetId}:${page}` });
      break;
    }
    // 发送消息：携带值广播给代码订阅者与 message:<channel> 绑定
    case OP.EMIT: {
      const channel = op.payload?.channel;
      if (!channel) {
        context?.logger?.warn?.('emit 动作缺少 channel');
        break;
      }
      const detail = { from: sourceId, value: op.payload?.value, event: eventPayload };
      if (context?.bus?.emit) context.bus.emit(channel, detail);
      else broadcast(channel, detail, store, context, depth, localScope);
      pushLog({ kind: 'message', label: '发送消息', from: sourceId, target: channel });
      break;
    }
    // 发起请求：成功后可把结果广播到指定通道
    case OP.REQUEST: {
      const url = resolveTemplate(op.payload?.url, scope);
      if (!url) {
        context?.logger?.warn?.('request 动作缺少 url');
        break;
      }
      if (typeof context?.request !== 'function') {
        context?.logger?.warn?.('request 能力未注入');
        break;
      }
      const channel = op.payload?.channel;
      const body = resolveTemplate(op.payload?.body, scope);
      const params = resolveTemplate(op.payload?.params, scope);
      context
        .request({
          url,
          method: op.payload?.method || 'GET',
          body,
          params,
          headers: op.payload?.headers,
        })
        .then((result) => {
          pushLog({ kind: 'request', label: '请求成功', from: sourceId, target: url });
          if (!channel) return;
          const detail = { from: sourceId, value: result };
          if (context?.bus?.emit) context.bus.emit(channel, detail);
          else broadcast(channel, detail, store, context, depth, localScope);
        })
        .catch((error) => {
          pushLog({ kind: 'request', label: `请求失败: ${error?.message || error}`, from: sourceId, target: url });
          context?.logger?.warn?.(`request 动作失败: ${error?.message || error}`, error);
        });
      break;
    }
    default:
      context?.logger?.warn?.(`未知动作类型: ${op.type}`);
  }
}

// 兜底广播：没有注入总线时直接扫描文档（同样遵守通道作用域）
function broadcast(channel, detail, store, context, depth, localScope = null) {
  const info = normalizeChannel(channel);
  if (!info.valid) return;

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

  const wanted = new Set(channelKeys(channel).map((key) => `message:${key}`));
  const targets = [];
  for (const root of roots) {
    walk(root, (node) => {
      const bindings = (node.events || []).filter((binding) => wanted.has(binding.on));
      if (bindings.length) targets.push({ node, bindings });
    });
  }

  for (const { node, bindings } of targets) {
    for (const binding of bindings) {
      for (const action of binding.actions || []) {
        dispatchAction(action, node.id, store, context, depth + 1, detail, localScope);
      }
    }
  }
}

// 触发某节点上绑定的全部事件（供渲染单元调用）
// payload 为事件携带的数据（如表单 values），动作里可用 {{ event.xxx }} 读取
export function triggerNodeEvent(node, eventName, store, context, localScope = null, payload = null) {
  const bindings = (node.events || []).filter((binding) => binding.on === eventName);
  const detail = { name: eventName, ...(payload && typeof payload === 'object' ? payload : {}) };
  for (const binding of bindings) {
    for (const action of binding.actions || []) {
      dispatchAction(action, node.id, store, context, 0, detail, localScope);
    }
  }
}
