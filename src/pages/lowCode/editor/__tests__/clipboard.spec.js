// 剪贴板回归：复制/剪切/粘贴的落点、id 重分配与历史合并
import { describe, expect, it } from 'vitest';
import { DocumentStore } from '../../core/document';
import { createClipboard } from '../clipboard';
import { createCommands } from '../commands';
import { History } from '../history';
import { createSelection } from '../selection';

// 只提供容器声明，用于判断粘贴落点
const registry = {
  get(type) {
    if (type === 'LcPage' || type === 'LcBox') {
      return { container: { slots: [{ name: 'default' }] } };
    }
    return {};
  },
};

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
          id: 'box',
          type: 'LcBox',
          version: 1,
          props: {},
          style: {},
          events: [],
          slots: {
            default: [
              {
                id: 'txt',
                type: 'LcText',
                version: 1,
                props: { text: '你好' },
                style: {},
                events: [],
              },
            ],
          },
        },
      ],
    },
  };
}

function setup() {
  const store = new DocumentStore(makeDoc());
  const history = new History();
  const commands = createCommands(store, history);
  const selection = createSelection();
  const clipboard = createClipboard({ store, commands, selection, registry });
  return { store, history, commands, selection, clipboard };
}

const boxChildren = (store) => store.getNode('box').slots.default;

describe('剪贴板复制与粘贴', () => {
  it('复制后粘贴到同级节点之后，并分配新 id', () => {
    const { store, history, selection, clipboard } = setup();
    selection.select('txt');
    expect(clipboard.copy()).toBe(1);
    expect(clipboard.paste()).toBe(1);

    const children = boxChildren(store);
    expect(children).toHaveLength(2);
    expect(children[1].id).not.toBe('txt');
    expect(children[1].props.text).toBe('你好');
    // 粘贴只产生一条历史记录
    expect(history.past).toHaveLength(1);
  });

  it('粘贴可撤销，撤销后节点数量恢复', () => {
    const { store, history, selection, clipboard } = setup();
    selection.select('txt');
    clipboard.copy();
    clipboard.paste();
    history.undo();
    expect(boxChildren(store)).toHaveLength(1);
  });

  it('复制容器时整棵子树一起复制且 id 全部重新分配', () => {
    const { store, selection, clipboard } = setup();
    selection.select('box');
    clipboard.copy();
    // 选中容器时粘贴进容器内部
    clipboard.paste();
    const children = boxChildren(store);
    expect(children).toHaveLength(2);
    const pasted = children[1];
    expect(pasted.type).toBe('LcBox');
    expect(pasted.id).not.toBe('box');
    expect(pasted.slots.default[0].id).not.toBe('txt');
    expect(pasted.slots.default[0].props.text).toBe('你好');
  });

  it('同时选中父子节点时只复制父节点', () => {
    const { store, selection, clipboard } = setup();
    selection.select('box');
    selection.select('txt', true);
    expect(clipboard.copy()).toBe(1);
    clipboard.paste();
    // 落点是主选中项 txt 之后，因此新容器粘进了原容器内部
    expect(store.root.slots.default).toHaveLength(1);
    expect(boxChildren(store)).toHaveLength(2);
    expect(boxChildren(store)[1].type).toBe('LcBox');
  });
});

describe('剪贴板剪切与边界情况', () => {
  it('剪切删除原节点，粘贴后整体回到页面', () => {
    const { store, selection, clipboard } = setup();
    selection.select('txt');
    expect(clipboard.cut()).toBe(1);
    expect(boxChildren(store)).toHaveLength(0);
    clipboard.paste();
    // 选中已清空，粘贴落在页面根槽末尾
    expect(store.root.slots.default).toHaveLength(2);
    expect(store.root.slots.default[1].props.text).toBe('你好');
  });

  it('空剪贴板不会产生改动', () => {
    const { history, clipboard } = setup();
    expect(clipboard.paste()).toBe(0);
    expect(history.past).toHaveLength(0);
  });

  it('根节点不可复制', () => {
    const { selection, clipboard } = setup();
    selection.select('root');
    expect(clipboard.copy()).toBe(0);
    expect(clipboard.hasContent()).toBe(false);
  });

  it('粘贴不继承锁定状态', () => {
    const { store, selection, clipboard } = setup();
    store.commit((doc) => {
      doc.slots.default[0].slots.default[0].meta = { locked: true };
      return ['txt'];
    });
    selection.select('txt');
    clipboard.copy();
    selection.select('root');
    clipboard.paste();
    const pasted = store.root.slots.default[1];
    expect(pasted.meta?.locked).toBeUndefined();
  });
});
