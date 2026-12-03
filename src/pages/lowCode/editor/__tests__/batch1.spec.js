// 第一批修复回归：锁定删除保护、emit/request 动作、导出忽略隐藏节点
import { describe, expect, it, vi } from 'vitest';
import { DocumentStore } from '../../core/document';
import { dispatchAction } from '../../core/action';
import { createContext } from '../../core/context';
import { findNode } from '../../core/tree';
import { createCommands } from '../commands';
import { generateRunnableHtml, generateVueSFC } from '../codegen';
import { History } from '../history';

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
        {
          id: 'sender',
          type: 'LcButton',
          version: 1,
          props: { text: '发送' },
          style: {},
          events: [
            { on: 'click', actions: [{ type: 'emit', payload: { channel: 'ping', value: 1 } }] },
          ],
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
              actions: [{ type: 'setProps', payload: { text: '收到消息' } }],
            },
          ],
        },
        {
          id: 'locked',
          type: 'LcText',
          version: 1,
          props: { text: '锁定节点' },
          style: {},
          events: [],
          meta: { locked: true },
        },
        {
          id: 'hidden',
          type: 'LcText',
          version: 1,
          props: { text: '隐藏节点内容' },
          style: {},
          events: [],
          meta: { hidden: true },
        },
      ],
    },
  };
}

describe('锁定节点删除保护', () => {
  it('removeNode 不会删除锁定节点', () => {
    const store = new DocumentStore(makeDoc());
    const commands = createCommands(store, new History());
    commands.removeNode('locked');
    expect(findNode(store.root, 'locked')).not.toBeNull();
  });

  it('removeNodes 会跳过锁定节点', () => {
    const store = new DocumentStore(makeDoc());
    const commands = createCommands(store, new History());
    commands.removeNodes(['locked', 'receiver']);
    expect(findNode(store.root, 'locked')).not.toBeNull();
    expect(findNode(store.root, 'receiver')).toBeNull();
  });
});

describe('emit 动作', () => {
  it('触发监听 message:channel 的节点动作', () => {
    const store = new DocumentStore(makeDoc());
    const ctx = createContext({});
    dispatchAction(
      { type: 'emit', payload: { channel: 'ping' } },
      'sender',
      store,
      ctx,
    );
    expect(findNode(store.root, 'receiver').node.props.text).toBe('收到消息');
  });

  it('缺少 channel 时不影响文档', () => {
    const store = new DocumentStore(makeDoc());
    const ctx = createContext({ logger: { warn: () => {}, error: () => {} } });
    const before = JSON.stringify(store.root);
    dispatchAction({ type: 'emit', payload: {} }, 'sender', store, ctx);
    expect(JSON.stringify(store.root)).toBe(before);
  });
});

describe('request 动作', () => {
  it('成功后把结果广播到指定通道', async () => {
    const store = new DocumentStore(makeDoc());
    const request = vi.fn().mockResolvedValue({ ok: true });
    const ctx = createContext({ request });

    dispatchAction(
      { type: 'request', payload: { url: '/api/demo', channel: 'ping' } },
      'sender',
      store,
      ctx,
    );

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(request).toHaveBeenCalledWith({ url: '/api/demo', method: 'GET' });
    expect(findNode(store.root, 'receiver').node.props.text).toBe('收到消息');
  });

  it('请求失败不抛异常', async () => {
    const store = new DocumentStore(makeDoc());
    const request = vi.fn().mockRejectedValue(new Error('网络错误'));
    const ctx = createContext({ request });
    const warn = vi.spyOn(ctx.logger, 'warn').mockImplementation(() => {});

    expect(() =>
      dispatchAction(
        { type: 'request', payload: { url: '/api/fail' } },
        'sender',
        store,
        ctx,
      ),
    ).not.toThrow();

    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(warn).toHaveBeenCalled();
  });
});

describe('导出忽略隐藏节点', () => {
  it('可运行 HTML 不包含隐藏节点', () => {
    const html = generateRunnableHtml(makeDoc());
    expect(html).not.toContain('隐藏节点内容');
    expect(html).toContain('初始');
  });

  it('Vue 组件不包含隐藏节点', () => {
    const sfc = generateVueSFC(makeDoc());
    expect(sfc).not.toContain('隐藏节点内容');
  });
});
