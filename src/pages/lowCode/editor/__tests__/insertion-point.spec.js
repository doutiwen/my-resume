// 文本插入点：属性面板记录光标，数据源向导按记录的位置插入字段
import { describe, expect, it } from 'vitest';
import { getInsertionPoint, rememberInsertionPoint, trackInsertion } from '../insertion-point';

describe('插入点记忆', () => {
  it('同一节点同一字段能取回光标', () => {
    rememberInsertionPoint({ nodeId: 'txt', field: 'text', start: 3, end: 5 });
    expect(getInsertionPoint('txt', 'text')).toEqual({ start: 3, end: 5 });
  });

  it('节点或字段对不上时视为没有记录', () => {
    rememberInsertionPoint({ nodeId: 'txt', field: 'text', start: 3, end: 3 });
    expect(getInsertionPoint('other', 'text')).toBeNull();
    expect(getInsertionPoint('txt', 'alt')).toBeNull();
    expect(getInsertionPoint(null, 'text')).toBeNull();
  });

  it('不传字段时只按节点匹配', () => {
    rememberInsertionPoint({ nodeId: 'txt', field: 'text', start: 2, end: 2 });
    expect(getInsertionPoint('txt')).toEqual({ start: 2, end: 2 });
  });

  it('缺少节点 id 的上报被忽略', () => {
    rememberInsertionPoint({ nodeId: 'txt', field: 'text', start: 1, end: 1 });
    rememberInsertionPoint({ field: 'text', start: 8, end: 8 });
    expect(getInsertionPoint('txt', 'text')).toEqual({ start: 1, end: 1 });
  });
});

describe('控件上报处理器', () => {
  const event = (selectionStart, selectionEnd) => ({
    target: { selectionStart, selectionEnd },
  });

  it('从原生事件的目标读选区', () => {
    const handler = trackInsertion({ ownerId: 'node1', name: 'text' });
    handler(event(4, 6));
    expect(getInsertionPoint('node1', 'text')).toEqual({ start: 4, end: 6 });
  });

  it('字段上没有节点 id 时不上报', () => {
    const handler = trackInsertion({ name: 'text' });
    handler(event(1, 1));
    expect(getInsertionPoint('nodeX', 'text')).toBeNull();
  });

  it('目标不是输入类元素时忽略', () => {
    const handler = trackInsertion({ ownerId: 'node2', name: 'text' });
    handler({ target: {} });
    handler(null);
    expect(getInsertionPoint('node2', 'text')).toBeNull();
  });
});
