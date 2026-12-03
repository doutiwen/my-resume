// 历史跳转回归：按索引回退/前进，保持文档状态一致
import { describe, expect, it } from 'vitest';
import { DocumentStore } from '../../core/document';
import { createCommands } from '../commands';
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
      default: ['a', 'b', 'c'].map((id) => ({
        id,
        type: 'LcText',
        version: 1,
        props: { text: id.toUpperCase() },
        style: {},
        events: [],
      })),
    },
  };
}

function setup() {
  const store = new DocumentStore(makeDoc());
  const history = new History();
  const commands = createCommands(store, history);
  // 三次互不合并的改动
  commands.updateProps('a', { text: 'A1' });
  commands.updateProps('b', { text: 'B1' });
  commands.updateProps('c', { text: 'C1' });
  return { store, history, commands };
}

describe('History.jumpTo', () => {
  it('回退到中间步骤后文档状态一致', () => {
    const { store, history } = setup();
    history.jumpTo(1);
    expect(history.past).toHaveLength(1);
    expect(history.future).toHaveLength(2);
    expect(store.getNode('a').props.text).toBe('A1');
    expect(store.getNode('b').props.text).toBe('B');
    expect(store.getNode('c').props.text).toBe('C');
  });

  it('再前进可恢复到最新状态', () => {
    const { store, history } = setup();
    history.jumpTo(1);
    history.jumpTo(3);
    expect(history.past).toHaveLength(3);
    expect(history.future).toHaveLength(0);
    expect(store.getNode('a').props.text).toBe('A1');
    expect(store.getNode('b').props.text).toBe('B1');
    expect(store.getNode('c').props.text).toBe('C1');
  });

  it('支持回到初始状态', () => {
    const { store, history } = setup();
    history.jumpTo(0);
    expect(history.past).toHaveLength(0);
    expect(store.getNode('a').props.text).toBe('A');
    expect(store.getNode('c').props.text).toBe('C');
  });

  it('越界索引会被夹紧到合法范围', () => {
    const { history } = setup();
    history.jumpTo(99);
    expect(history.past).toHaveLength(3);
    history.jumpTo(-5);
    expect(history.past).toHaveLength(0);
  });

  it('回退后执行新操作会清空可重做分支', () => {
    const { store, history, commands } = setup();
    history.jumpTo(1);
    commands.updateProps('b', { text: 'B2' });
    expect(history.future).toHaveLength(0);
    expect(store.getNode('b').props.text).toBe('B2');
  });
});
