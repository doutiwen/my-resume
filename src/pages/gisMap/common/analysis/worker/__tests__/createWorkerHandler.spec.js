import { describe, it, expect } from 'vitest';
import { createWorkerHandler } from '../createWorkerHandler.js';
import {
  MessageType,
  createCancelMessage,
  createInitMessage,
  createRunMessage,
} from '../protocol.js';

/** 四个 1°×1° 的行政区，两两同区 */
function buildFeatures() {
  const features = [];
  for (let col = 0; col < 2; col += 1) {
    for (let row = 0; row < 2; row += 1) {
      const x = 100 + col;
      const y = 25 + row;
      features.push({
        id: `D${col}${row}`,
        geometry: {
          type: 'Polygon',
          coordinates: [[[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1], [x, y]]],
        },
        properties: { region: row === 0 ? 'south' : 'north' },
      });
    }
  }
  return features;
}

/** 构造处理器与消息收集器 */
function setup(extra = {}) {
  const messages = [];
  const handler = createWorkerHandler({
    postMessage: (message) => messages.push(message),
    yieldFn: () => Promise.resolve(),
    ...extra,
  });
  return { handler, messages };
}

const findMessage = (messages, type, taskId) =>
  messages.find((m) => m.type === type && (taskId === undefined || m.taskId === taskId));

describe('S 组：Worker 处理器', () => {
  it('S1 初始化后回送数据集摘要', async () => {
    const { handler, messages } = setup();
    await handler.handle(createInitMessage(buildFeatures()));

    const ready = findMessage(messages, MessageType.READY);
    expect(ready.payload.size).toBe(4);
    expect(ready.payload.indexKind).toBe('rtree');
    expect(ready.payload.invalid).toEqual([]);
    expect(handler.dataset.size).toBe(4);
  });

  it('S2 聚合任务返回统计表', async () => {
    const { handler, messages } = setup();
    await handler.handle(createInitMessage(buildFeatures()));
    await handler.handle(
      createRunMessage(1, [{ op: 'aggregate', params: { groupBy: 'region', metrics: ['count'] } }])
    );

    const result = findMessage(messages, MessageType.RESULT, 1);
    expect(result.payload.kind).toBe('table');
    expect(result.payload.data.totals.count).toBe(4);
  });

  it('S3 缓冲任务返回图层结果', async () => {
    const { handler, messages } = setup();
    await handler.handle(createInitMessage(buildFeatures()));
    await handler.handle(createRunMessage(2, [{ op: 'buffer', params: { distance: 100 } }]));

    const result = findMessage(messages, MessageType.RESULT, 2);
    expect(result.payload.kind).toBe('layer');
    expect(result.payload.data.count).toBe(4);
    expect(Array.isArray(result.payload.data.features)).toBe(true);
  });

  it('S4 未知算子会回送错误而不是静默失败', async () => {
    const { handler, messages } = setup();
    await handler.handle(createInitMessage(buildFeatures()));
    await handler.handle(createRunMessage(3, [{ op: 'notExists' }]));

    const error = findMessage(messages, MessageType.ERROR, 3);
    expect(error.payload.message).toMatch(/未知算子/);
  });

  it('S5 取消任务会回送取消消息', async () => {
    const { handler, messages } = setup({ yieldFn: () => new Promise((r) => setTimeout(r, 0)) });
    await handler.handle(createInitMessage(buildFeatures()));

    const running = handler.handle(
      createRunMessage(4, [
        { op: 'buffer', params: { distance: 100 } },
        { op: 'aggregate', params: { groupBy: 'region' } },
      ])
    );
    handler.handle(createCancelMessage(4));
    await running;

    expect(findMessage(messages, MessageType.CANCELLED, 4)).toBeTruthy();
    expect(handler.busy).toBe(false);
  });

  it('S6 并发提交会被拒绝', async () => {
    const { handler, messages } = setup({ yieldFn: () => new Promise((r) => setTimeout(r, 0)) });
    await handler.handle(createInitMessage(buildFeatures()));

    const first = handler.handle(createRunMessage(5, [{ op: 'buffer', params: { distance: 100 } }]));
    const second = handler.handle(createRunMessage(6, [{ op: 'buffer', params: { distance: 100 } }]));

    await second;
    expect(findMessage(messages, MessageType.ERROR, 6).payload.message).toMatch(/已有任务正在执行/);

    await first;
  });

  it('S7 进度消息会随着步骤上报', async () => {
    const { handler, messages } = setup();
    await handler.handle(createInitMessage(buildFeatures()));
    await handler.handle(
      createRunMessage(7, [
        { op: 'buffer', params: { distance: 100 } },
        { op: 'aggregate', params: { groupBy: 'region' } },
      ])
    );

    const progress = messages.filter((m) => m.type === MessageType.PROGRESS);
    expect(progress.length).toBeGreaterThan(0);
    expect(progress.every((m) => m.taskId === 7)).toBe(true);
  });

  it('S8 未初始化时也能执行，按空数据集处理', async () => {
    const { handler, messages } = setup();
    await handler.handle(createRunMessage(8, [{ op: 'aggregate', params: {} }]));

    const result = findMessage(messages, MessageType.RESULT, 8);
    expect(result.payload.data.totals.count).toBe(0);
  });

  it('S9 未知消息类型回送错误', async () => {
    const messages = [];
    const handler = createWorkerHandler({ postMessage: (m) => messages.push(m) });
    await handler.handle({ type: 'hack', taskId: 9 });
    expect(messages[0].type).toBe(MessageType.ERROR);
    expect(messages[0].payload.message).toMatch(/未知消息类型/);
  });

  it('S10 释放后数据集被清空', async () => {
    const { handler } = setup();
    await handler.handle(createInitMessage(buildFeatures()));
    expect(handler.dataset).not.toBeNull();
    await handler.handle({ type: MessageType.DISPOSE });
    expect(handler.dataset).toBeNull();
  });

  it('S11 任务可指定起始数据，覆盖初始化时的数据集', async () => {
    const { handler, messages } = setup();
    await handler.handle(createInitMessage(buildFeatures()));

    // 起始数据只给一个要素，聚合结果应只统计到它
    await handler.handle(
      createRunMessage(
        11,
        [{ op: 'aggregate', params: { groupBy: 'region', metrics: ['count'] } }],
        { features: [buildFeatures()[0]], count: 1 }
      )
    );

    const result = findMessage(messages, MessageType.RESULT, 11);
    expect(result.payload.data.totals.count).toBe(1);
    // 数据集本身没有被替换
    expect(handler.dataset.size).toBe(4);
  });
});
