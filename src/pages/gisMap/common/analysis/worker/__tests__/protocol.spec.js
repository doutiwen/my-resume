import { describe, it, expect } from 'vitest';
import {
  MessageType,
  createCancelMessage,
  createCancelledMessage,
  createErrorMessage,
  createInitMessage,
  createProgressMessage,
  createReadyMessage,
  createResultMessage,
  createRunMessage,
} from '../protocol.js';

describe('R 组：Worker 消息协议', () => {
  it('R1 初始化消息携带要素数组', () => {
    const features = [{ id: 1 }];
    expect(createInitMessage(features)).toEqual({ type: MessageType.INIT, payload: { features } });
    expect(createInitMessage().payload.features).toEqual([]);
  });

  it('R2 执行消息携带任务号与步骤', () => {
    const steps = [{ op: 'buffer', params: { distance: 100 } }];
    expect(createRunMessage(7, steps)).toEqual({
      type: MessageType.RUN,
      taskId: 7,
      payload: { steps },
    });
  });

  it('R3 取消消息只需任务号', () => {
    expect(createCancelMessage(7)).toEqual({ type: MessageType.CANCEL, taskId: 7 });
  });

  it('R4 进度与结果消息按任务号路由', () => {
    expect(createProgressMessage(7, { percent: 50 })).toEqual({
      type: MessageType.PROGRESS,
      taskId: 7,
      payload: { percent: 50 },
    });
    expect(createResultMessage(7, { kind: 'table', data: {} })).toEqual({
      type: MessageType.RESULT,
      taskId: 7,
      payload: { kind: 'table', data: {} },
    });
  });

  it('R5 错误消息会规范化异常信息', () => {
    const fromError = createErrorMessage(7, new Error('几何无效'));
    expect(fromError.type).toBe(MessageType.ERROR);
    expect(fromError.taskId).toBe(7);
    expect(fromError.payload.message).toBe('几何无效');

    // 非 Error 入参也要能转成可读信息
    expect(createErrorMessage(7, '字符串错误').payload.message).toBe('字符串错误');
  });

  it('R6 就绪与取消消息结构正确', () => {
    expect(createReadyMessage({ size: 3 }).type).toBe(MessageType.READY);
    expect(createCancelledMessage(7)).toEqual({ type: MessageType.CANCELLED, taskId: 7 });
  });

  it('R7 执行消息可携带起始数据，用于分段执行', () => {
    const steps = [{ op: 'overlay', params: {} }];
    const source = { features: [{ id: 'a' }], count: 1 };

    const message = createRunMessage(8, steps, source);
    expect(message.payload).toEqual({ steps, source });
    // 不传起始数据时 payload 里不该出现多余字段
    expect(createRunMessage(9, steps).payload).toEqual({ steps });
  });
});
