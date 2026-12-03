// P0 回归：节点移动、批量删除、订阅隔离、多选
import { describe, expect, it, vi } from 'vitest';
import { DocumentStore } from '../../core/document';
import { findNode, moveNode } from '../../core/tree';
import { createCommands } from '../commands';
import { adjustMoveIndex } from '../dnd';
import { History } from '../history';
import { createSelection } from '../selection';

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
        { id: 'a', type: 'LcText', version: 1, props: { text: 'A' }, style: {}, events: [] },
        { id: 'b', type: 'LcText', version: 1, props: { text: 'B' }, style: {}, events: [] },
        { id: 'c', type: 'LcText', version: 1, props: { text: 'C' }, style: {}, events: [] },
      ],
    },
  };
}

function childIds(doc) {
  return doc.slots.default.map((item) => item.id);
}

describe('adjustMoveIndex', () => {
  it('同插槽向下移动时下标前移一位', () => {
    expect(adjustMoveIndex({ sameSlot: true, sourceIndex: 0, targetIndex: 2 })).toBe(1);
  });

  it('同插槽向上移动时下标不变', () => {
    expect(adjustMoveIndex({ sameSlot: true, sourceIndex: 2, targetIndex: 1 })).toBe(1);
  });

  it('跨插槽移动时下标不变', () => {
    expect(adjustMoveIndex({ sameSlot: false, sourceIndex: 0, targetIndex: 2 })).toBe(2);
  });
});

describe('moveNode', () => {
  it('同插槽内向下移动', () => {
    const doc = makeDoc();
    moveNode(doc, 'a', 'root', 'default', 2);
    expect(childIds(doc)).toEqual(['b', 'c', 'a']);
  });

  it('同插槽内向上移动', () => {
    const doc = makeDoc();
    moveNode(doc, 'c', 'root', 'default', 0);
    expect(childIds(doc)).toEqual(['c', 'a', 'b']);
  });
});

describe('commands.removeNodes', () => {
  it('批量删除后可以整体撤销', () => {
    const store = new DocumentStore(makeDoc());
    const history = new History();
    const commands = createCommands(store, history);

    commands.removeNodes(['a', 'c']);
    expect(childIds(store.root)).toEqual(['b']);

    history.undo();
    expect(childIds(store.root)).toEqual(['a', 'b', 'c']);

    history.redo();
    expect(childIds(store.root)).toEqual(['b']);
  });

  it('父节点被选中时跳过其子节点，避免重复删除', () => {
    const store = new DocumentStore(makeDoc());
    const history = new History();
    const commands = createCommands(store, history);

    // 把 b 包进容器再同时选中容器与 b
    store.commit((doc) => {
      const box = { id: 'box', type: 'LcBox', version: 1, props: {}, style: {}, events: [], slots: { default: [] } };
      doc.slots.default.push(box);
      const b = findNode(doc, 'b').node;
      doc.slots.default = doc.slots.default.filter((n) => n.id !== 'b');
      box.slots.default.push(b);
      return ['root', 'box'];
    });

    commands.removeNodes(['box', 'b']);
    expect(findNode(store.root, 'box')).toBeNull();

    history.undo();
    expect(findNode(store.root, 'box')).not.toBeNull();
    expect(findNode(store.root, 'b')).not.toBeNull();
  });
});

describe('文档订阅隔离', () => {
  it('只通知被修改的节点', () => {
    const store = new DocumentStore(makeDoc());
    const spyA = vi.fn();
    const spyB = vi.fn();
    store.subscribe('a', spyA);
    store.subscribe('b', spyB);

    store.commit((doc) => {
      doc.slots.default[0].props = { text: 'A2' };
      return ['a'];
    });

    expect(spyA).toHaveBeenCalledTimes(1);
    expect(spyB).not.toHaveBeenCalled();
  });
});

describe('多选', () => {
  it('支持追加与取消选中', () => {
    const selection = createSelection();
    selection.select('a');
    selection.select('b', true);
    expect(selection.state.selectedIds).toEqual(['a', 'b']);
    expect(selection.state.selectedId).toBe('b');

    selection.select('a', true);
    expect(selection.state.selectedIds).toEqual(['b']);
    expect(selection.state.selectedId).toBe('b');

    selection.clear();
    expect(selection.state.selectedIds).toEqual([]);
  });
});
