// 切换页面动作：多页容器在多页面之间跳转（表单提交 → 结果页这类流程）
import { describe, expect, it, vi } from 'vitest';
import { createContext } from '../../core/context';
import { DocumentStore } from '../../core/document';
import { dispatchAction } from '../../core/action';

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
          id: 'pages1',
          type: 'LcPages',
          version: 1,
          props: {
            pages: [
              { key: 'page1', title: '填写' },
              { key: 'page2', title: '完成' },
            ],
            activeKey: 'page1',
          },
          style: {},
          events: [],
          slots: { page1: [], page2: [] },
        },
        { id: 'btn', type: 'LcButton', version: 1, props: { text: '下一步' }, style: {}, events: [] },
      ],
    },
  };
}

function makeCtx(logger = { warn: () => {}, error: () => {} }) {
  return createContext({ state: {}, logger });
}

describe('switchPage 动作', () => {
  it('把目标多页容器的 activeKey 改成指定页面', () => {
    const store = new DocumentStore(makeDoc());
    dispatchAction(
      { type: 'switchPage', target: 'pages1', payload: { page: 'page2' } },
      'btn',
      store,
      makeCtx(),
    );
    expect(store.getNode('pages1').props.activeKey).toBe('page2');
  });

  it('页面 key 支持表达式（可读事件数据）', () => {
    const store = new DocumentStore(makeDoc());
    dispatchAction(
      { type: 'switchPage', target: 'pages1', payload: { page: '{{ event.next }}' } },
      'btn',
      store,
      makeCtx(),
      0,
      { next: 'page2' },
    );
    expect(store.getNode('pages1').props.activeKey).toBe('page2');
  });

  it('未指定 target 时切换动作来源节点自身', () => {
    const store = new DocumentStore(makeDoc());
    dispatchAction({ type: 'switchPage', payload: { page: 'page2' } }, 'pages1', store, makeCtx());
    expect(store.getNode('pages1').props.activeKey).toBe('page2');
  });

  it('缺少页面 key 时不改文档', () => {
    const store = new DocumentStore(makeDoc());
    const warn = vi.fn();
    dispatchAction({ type: 'switchPage', target: 'pages1' }, 'btn', store, makeCtx({ warn }));
    expect(store.getNode('pages1').props.activeKey).toBe('page1');
    expect(warn).toHaveBeenCalled();
  });

  it('目标节点不存在时只告警', () => {
    const store = new DocumentStore(makeDoc());
    const warn = vi.fn();
    dispatchAction(
      { type: 'switchPage', target: 'missing', payload: { page: 'page2' } },
      'btn',
      store,
      makeCtx({ warn }),
    );
    expect(store.getNode('pages1').props.activeKey).toBe('page1');
    expect(warn).toHaveBeenCalled();
  });

  it('其它属性不受影响', () => {
    const store = new DocumentStore(makeDoc());
    dispatchAction(
      { type: 'switchPage', target: 'pages1', payload: { page: 'page2' } },
      'btn',
      store,
      makeCtx(),
    );
    expect(store.getNode('pages1').props.pages).toHaveLength(2);
  });
});
