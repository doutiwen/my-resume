// 消息命名空间回归：page / container 作用域与兼容性
import { describe, expect, it, vi } from 'vitest';
import { createBus } from '../../core/bus';
import { channelKeys, composeChannel, normalizeChannel } from '../../core/channel';
import { createContext } from '../../core/context';
import { DocumentStore } from '../../core/document';
import { findNode } from '../../core/tree';

function textNode(id, text, events = []) {
  return { id, type: 'LcText', version: 1, props: { text }, style: {}, events };
}

function box(id, children) {
  return {
    id,
    type: 'LcBox',
    version: 1,
    props: {},
    style: {},
    events: [],
    slots: { default: children },
  };
}

function makeDoc() {
  return {
    id: 'root',
    type: 'LcPage',
    version: 1,
    props: {},
    style: {},
    events: [],
    slots: {
      default: [
        box('boxA', [
          textNode('a1', 'A1', [
            { on: 'message:page:ping', actions: [{ type: 'setProps', payload: { text: 'A1收到' } }] },
          ]),
          textNode('a2', 'A2', [
            {
              on: 'message:container:boxA:ping',
              actions: [{ type: 'setProps', payload: { text: 'A2收到' } }],
            },
          ]),
        ]),
        box('boxB', [
          // 旧写法：裸通道名，等价 page 作用域
          textNode('b1', 'B1', [
            { on: 'message:ping', actions: [{ type: 'setProps', payload: { text: 'B1收到' } }] },
          ]),
          textNode('b2', 'B2', [
            {
              on: 'message:container:boxA:ping',
              actions: [{ type: 'setProps', payload: { text: 'B2收到' } }],
            },
          ]),
        ]),
      ],
    },
  };
}

describe('通道解析', () => {
  it('page 作用域同时兼容带前缀与裸名', () => {
    expect(normalizeChannel('page:refresh')).toMatchObject({ scope: 'page', name: 'refresh' });
    expect(normalizeChannel('refresh')).toMatchObject({ scope: 'page', name: 'refresh' });
    expect(channelKeys('refresh')).toEqual(['refresh', 'page:refresh']);
    expect(channelKeys('page:refresh')).toEqual(['refresh', 'page:refresh']);
  });

  it('container 作用域解析出容器与通道名', () => {
    const info = normalizeChannel('container:boxA:refresh');
    expect(info).toMatchObject({ scope: 'container', containerId: 'boxA', name: 'refresh' });
    expect(channelKeys(info.full)).toEqual(['container:boxA:refresh']);
  });

  it('空通道与缺容器 id 视为无效', () => {
    expect(normalizeChannel('').valid).toBe(false);
    expect(composeChannel({ scope: 'container', containerId: '', name: 'ping' })).toBe('');
    expect(composeChannel({ scope: 'page', name: 'ping' })).toBe('page:ping');
    expect(composeChannel({ scope: 'container', containerId: 'boxA', name: 'ping' })).toBe(
      'container:boxA:ping',
    );
  });
});

describe('page 作用域广播', () => {
  it('全局消息能到达所有 page 绑定（含旧写法）', () => {
    const store = new DocumentStore(makeDoc());
    const runtime = { context: null };
    const bus = createBus({ getStore: () => store, getContext: () => runtime.context });
    runtime.context = createContext({ bus });

    bus.emit('page:ping', { value: 1 });

    expect(findNode(store.root, 'a1').node.props.text).toBe('A1收到');
    expect(findNode(store.root, 'b1').node.props.text).toBe('B1收到');
    // 容器作用域的监听者不应被全局消息触发
    expect(findNode(store.root, 'a2').node.props.text).toBe('A2');
    expect(findNode(store.root, 'b2').node.props.text).toBe('B2');
  });
});

describe('container 作用域广播', () => {
  it('只触发该子树内的监听者', () => {
    const store = new DocumentStore(makeDoc());
    const runtime = { context: null };
    const bus = createBus({ getStore: () => store, getContext: () => runtime.context });
    runtime.context = createContext({ bus });

    bus.emit('container:boxA:ping', { value: 1 });

    expect(findNode(store.root, 'a2').node.props.text).toBe('A2收到');
    // 兄弟容器里的同通道监听者不受影响
    expect(findNode(store.root, 'b2').node.props.text).toBe('B2');
  });

  it('容器不存在时告警且不派发', () => {
    const store = new DocumentStore(makeDoc());
    const runtime = { context: null };
    const bus = createBus({ getStore: () => store, getContext: () => runtime.context });
    const logger = { warn: vi.fn(), error: vi.fn() };
    runtime.context = createContext({ bus, logger });

    bus.emit('container:missing:ping', { value: 1 });

    expect(logger.warn).toHaveBeenCalled();
    expect(findNode(store.root, 'a2').node.props.text).toBe('A2');
  });
});

describe('代码级订阅', () => {
  it('裸名订阅能收到 page: 前缀消息', () => {
    const store = new DocumentStore(makeDoc());
    const runtime = { context: null };
    const bus = createBus({ getStore: () => store, getContext: () => runtime.context });
    runtime.context = createContext({ bus });

    const spy = vi.fn();
    bus.on('ping', spy);
    bus.emit('page:ping', { value: 1 });
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('容器通道只通知订阅了完整通道的监听者', () => {
    const store = new DocumentStore(makeDoc());
    const runtime = { context: null };
    const bus = createBus({ getStore: () => store, getContext: () => runtime.context });
    runtime.context = createContext({ bus });

    const shortSpy = vi.fn();
    const fullSpy = vi.fn();
    bus.on('ping', shortSpy);
    bus.on('container:boxA:ping', fullSpy);

    bus.emit('container:boxA:ping', { value: 1 });

    expect(shortSpy).not.toHaveBeenCalled();
    expect(fullSpy).toHaveBeenCalledTimes(1);
  });
});
