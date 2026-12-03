// 通信能力回归：动作参数表达式、页面状态、消息总线
import { describe, expect, it, vi } from 'vitest';
import { createBus } from '../../core/bus';
import { createContext } from '../../core/context';
import { DocumentStore } from '../../core/document';
import { dispatchAction } from '../../core/action';
import { resolveTemplate } from '../../core/expression';
import { findNode } from '../../core/tree';

function makeDoc() {
  return {
    id: 'root',
    type: 'LcPage',
    version: 1,
    props: {},
    style: {},
    events: [],
    state: { greeting: '你好' },
    slots: {
      default: [
        {
          id: 'sender',
          type: 'LcButton',
          version: 1,
          props: { text: '发送' },
          style: {},
          events: [],
        },
        {
          id: 'receiver',
          type: 'LcText',
          version: 1,
          props: { text: '初始' },
          style: {},
          events: [
            {
              on: 'message:ping',
              actions: [{ type: 'setProps', payload: { text: '{{ event.value }}' } }],
            },
          ],
        },
      ],
    },
  };
}

describe('resolveTemplate', () => {
  it('整体表达式保留原始类型', () => {
    expect(resolveTemplate('{{ count }}', { count: 3 })).toBe(3);
    expect(resolveTemplate('{{ flag }}', { flag: false })).toBe(false);
  });

  it('混合文本做字符串插值', () => {
    expect(resolveTemplate('共 {{ count }} 条', { count: 3 })).toBe('共 3 条');
  });

  it('非字符串原样返回', () => {
    expect(resolveTemplate(5)).toBe(5);
  });
});

describe('setState 动作', () => {
  it('写入页面状态', () => {
    const store = new DocumentStore(makeDoc());
    const pageState = {};
    const ctx = createContext({ state: pageState });
    dispatchAction(
      { type: 'setState', payload: { greeting: '来自动作' } },
      'sender',
      store,
      ctx,
    );
    expect(pageState.greeting).toBe('来自动作');
  });

  it('支持用表达式引用消息数据', () => {
    const store = new DocumentStore(makeDoc());
    const pageState = {};
    const ctx = createContext({ state: pageState });
    dispatchAction(
      { type: 'setState', payload: { greeting: '{{ event.value }}' } },
      'sender',
      store,
      ctx,
      0,
      { value: '消息值' },
    );
    expect(pageState.greeting).toBe('消息值');
  });
});

describe('消息总线', () => {
  it('代码级订阅与 schema 绑定都能收到消息', () => {
    const store = new DocumentStore(makeDoc());
    const pageState = {};
    const runtime = { context: null };
    const bus = createBus({ getStore: () => store, getContext: () => runtime.context });
    runtime.context = createContext({ state: pageState, bus });

    const spy = vi.fn();
    bus.on('ping', spy);

    dispatchAction({ type: 'emit', payload: { channel: 'ping', value: '带参消息' } }, 'sender', store, runtime.context);

    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.calls[0][0].value).toBe('带参消息');
    // schema 绑定的 setProps 通过 {{ event.value }} 拿到消息值
    expect(findNode(store.root, 'receiver').node.props.text).toBe('带参消息');
  });

  it('取消订阅后不再收到消息', () => {
    const store = new DocumentStore(makeDoc());
    const runtime = { context: null };
    const bus = createBus({ getStore: () => store, getContext: () => runtime.context });
    runtime.context = createContext({ bus });

    const spy = vi.fn();
    const off = bus.on('ping', spy);
    off();
    bus.emit('ping', { value: 1 });
    expect(spy).not.toHaveBeenCalled();
  });

  it('消息 handler 抛错不影响其它订阅者', () => {
    const store = new DocumentStore(makeDoc());
    const runtime = { context: null };
    const bus = createBus({ getStore: () => store, getContext: () => runtime.context });
    const logger = { warn: vi.fn(), error: vi.fn() };
    runtime.context = createContext({ bus, logger });

    bus.on('ping', () => {
      throw new Error('boom');
    });
    const spy = vi.fn();
    bus.on('ping', spy);

    bus.emit('ping', { value: 1 });
    expect(spy).toHaveBeenCalledTimes(1);
    expect(logger.warn).toHaveBeenCalled();
  });
});
