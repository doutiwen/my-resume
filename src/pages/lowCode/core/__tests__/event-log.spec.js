// 事件日志回归：最新在最前、条数封顶、清空后不影响后续写入
import { beforeEach, describe, expect, it } from 'vitest';
import { clearLog, eventLog, pushLog } from '../event-log';

describe('eventLog 事件日志', () => {
  beforeEach(() => {
    clearLog();
  });

  it('新日志排在最前并带时间戳', () => {
    pushLog({ kind: 'action', label: '修改属性', from: 'a', target: 'b' });
    pushLog({ kind: 'message', label: '发送消息', from: 'a', target: 'order' });
    expect(eventLog.items).toHaveLength(2);
    expect(eventLog.items[0]).toMatchObject({ kind: 'message', target: 'order' });
    expect(eventLog.items[1]).toMatchObject({ kind: 'action', target: 'b' });
    expect(typeof eventLog.items[0].at).toBe('number');
  });

  it('超过上限后只保留最近 200 条', () => {
    for (let i = 0; i < 230; i += 1) pushLog({ kind: 'action', label: `第 ${i} 条` });
    expect(eventLog.items).toHaveLength(200);
    // 最新的在最前，最旧的已被丢弃
    expect(eventLog.items[0].label).toBe('第 229 条');
    expect(eventLog.items[199].label).toBe('第 30 条');
  });

  it('清空后可以继续写入', () => {
    pushLog({ kind: 'action', label: '一' });
    clearLog();
    expect(eventLog.items).toHaveLength(0);
    pushLog({ kind: 'action', label: '二' });
    expect(eventLog.items).toHaveLength(1);
    expect(eventLog.items[0].label).toBe('二');
  });
});
