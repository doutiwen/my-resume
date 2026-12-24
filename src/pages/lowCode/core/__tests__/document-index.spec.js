// 文档索引回归：id 索引必须与文档结构始终一致
// 背景：索引按版本懒重建，凡是"结构变了"的操作都要能读到新结构，
// 否则渲染会拿到旧节点（这类 bug 极难排查，所以单独钉住）。
import { describe, expect, it } from 'vitest';
import { DocumentStore } from '../document';
import { insertNode, moveNode, removeNode } from '../tree';

function makeDoc() {
  return {
    id: 'root',
    type: 'LcPage',
    version: 1,
    props: { title: '索引测试' },
    style: {},
    events: [],
    slots: {
      default: [
        {
          id: 'box',
          type: 'LcBox',
          version: 1,
          props: {},
          style: {},
          events: [],
          slots: {
            default: [
              { id: 't1', type: 'LcText', version: 1, props: { text: '一' }, style: {}, events: [] },
              { id: 't2', type: 'LcText', version: 1, props: { text: '二' }, style: {}, events: [] },
            ],
          },
        },
      ],
    },
  };
}

describe('DocumentStore id 索引', () => {
  it('按 id 取到节点与位置信息', () => {
    const store = new DocumentStore(makeDoc());
    expect(store.getNode('t2').props.text).toBe('二');
    expect(store.find('t2')).toMatchObject({ parentId: 'box', slotName: 'default', index: 1 });
    // 根节点没有父级信息
    expect(store.find('root')).toEqual({ node: expect.objectContaining({ id: 'root' }) });
    expect(store.getNode('missing')).toBeNull();
    expect(store.find('missing')).toBeNull();
  });

  it('新增节点后立刻能查到', () => {
    const store = new DocumentStore(makeDoc());
    store.commit((doc) => insertNode(doc, 'box', 'default', { id: 't3', type: 'LcText', slots: {} }));
    expect(store.getNode('t3')).toBeTruthy();
    expect(store.find('t3').index).toBe(2);
  });

  it('删除节点后查不到，剩余节点下标同步更新', () => {
    const store = new DocumentStore(makeDoc());
    store.commit((doc) => removeNode(doc, 't1').affected);
    expect(store.getNode('t1')).toBeNull();
    expect(store.find('t2').index).toBe(0);
  });

  it('移动节点后父级与下标同步更新', () => {
    const store = new DocumentStore(makeDoc());
    store.commit((doc) => moveNode(doc, 't1', 'root', 'default', 0));
    expect(store.find('t1')).toMatchObject({ parentId: 'root', slotName: 'default', index: 0 });
    expect(store.find('box').index).toBe(1);
  });

  it('整份替换文档后索引整体重建', () => {
    const store = new DocumentStore(makeDoc());
    expect(store.getNode('t1')).toBeTruthy();
    store.replace({
      id: 'root2',
      type: 'LcPage',
      version: 1,
      props: {},
      style: {},
      events: [],
      slots: { default: [{ id: 'n1', type: 'LcText', version: 1, props: {}, style: {}, events: [] }] },
    });
    expect(store.getNode('t1')).toBeNull();
    expect(store.getNode('n1')).toBeTruthy();
  });

  it('快照是新对象，嵌套字段共用引用', () => {
    const store = new DocumentStore(makeDoc());
    const node = store.getNode('t1');
    const snap = store.getSnapshot('t1');
    expect(snap).not.toBe(node);
    expect(snap.props).toBe(node.props);
    expect(store.getSnapshot('missing')).toBeNull();
  });
});
