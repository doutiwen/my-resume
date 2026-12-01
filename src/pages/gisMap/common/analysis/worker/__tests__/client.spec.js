import { describe, it, expect } from 'vitest';
import { createAnalysisClient } from '../AnalysisClient.js';
import { AnalysisAbortError } from '../../operators/abort.js';
import { MessageType } from '../protocol.js';

/** 模拟 Worker：只实现 postMessage / terminate / onmessage */
function createFakeWorker() {
  const fake = {
    sent: [],
    terminated: false,
    onmessage: null,
    postMessage(message) {
      fake.sent.push(message);
    },
    terminate() {
      fake.terminated = true;
    },
    emit(message) {
      fake.onmessage?.({ data: message });
    },
  };
  return fake;
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** 建一个已完成初始化的客户端 */
async function createReadyClient(features = []) {
  const fake = createFakeWorker();
  const client = createAnalysisClient({ createWorker: () => fake });
  const initPromise = client.init(features);
  fake.emit({ type: MessageType.READY, payload: { size: features.length } });
  await initPromise;
  return { client, fake };
}

describe('T 组：分析客户端', () => {
  it('T1 init 发送初始化消息，收到 ready 后完成', async () => {
    const fake = createFakeWorker();
    const client = createAnalysisClient({ createWorker: () => fake });

    const promise = client.init([{ id: 1 }]);
    expect(fake.sent[0]).toEqual({ type: MessageType.INIT, payload: { features: [{ id: 1 }] } });

    fake.emit({ type: MessageType.READY, payload: { size: 1, indexKind: 'rtree' } });
    await expect(promise).resolves.toEqual({ size: 1, indexKind: 'rtree' });
    expect(client.ready).toEqual({ size: 1, indexKind: 'rtree' });
  });

  it('T2 run 会先等初始化完成再提交任务', async () => {
    const fake = createFakeWorker();
    const client = createAnalysisClient({ createWorker: () => fake });

    const initPromise = client.init([]);
    const runPromise = client.run([{ op: 'aggregate', params: {} }]);
    // 初始化还没完成时不应发出 run
    expect(fake.sent.some((m) => m.type === MessageType.RUN)).toBe(false);

    fake.emit({ type: MessageType.READY, payload: { size: 0 } });
    await initPromise;
    await flush();

    const runMessage = fake.sent.find((m) => m.type === MessageType.RUN);
    expect(runMessage.payload.steps).toHaveLength(1);

    fake.emit({
      type: MessageType.RESULT,
      taskId: runMessage.taskId,
      payload: { kind: 'table', data: { rows: [] } },
    });
    await expect(runPromise).resolves.toEqual({ kind: 'table', data: { rows: [] } });
  });

  it('T3 进度事件会转发给调用方', async () => {
    const { client, fake } = await createReadyClient();
    const events = [];
    const runPromise = client.run([{ op: 'aggregate' }], { onProgress: (e) => events.push(e) });
    await flush();

    const runMessage = fake.sent.find((m) => m.type === MessageType.RUN);
    fake.emit({ type: MessageType.PROGRESS, taskId: runMessage.taskId, payload: { percent: 50 } });
    fake.emit({
      type: MessageType.RESULT,
      taskId: runMessage.taskId,
      payload: { kind: 'table', data: {} },
    });

    await runPromise;
    expect(events).toEqual([{ percent: 50 }]);
  });

  it('T4 Worker 报错会转成 rejected Promise', async () => {
    const { client, fake } = await createReadyClient();
    const runPromise = client.run([]);
    await flush();

    const runMessage = fake.sent.find((m) => m.type === MessageType.RUN);
    fake.emit({ type: MessageType.ERROR, taskId: runMessage.taskId, payload: { message: '几何无效' } });

    await expect(runPromise).rejects.toThrow('几何无效');
  });

  it('T5 Worker 回送取消会转成 AnalysisAbortError', async () => {
    const { client, fake } = await createReadyClient();
    const runPromise = client.run([]);
    await flush();

    const runMessage = fake.sent.find((m) => m.type === MessageType.RUN);
    fake.emit({ type: MessageType.CANCELLED, taskId: runMessage.taskId });

    await expect(runPromise).rejects.toBeInstanceOf(AnalysisAbortError);
  });

  it('T6 外部 AbortSignal 会转成 cancel 消息', async () => {
    const { client, fake } = await createReadyClient();
    const controller = new AbortController();
    const runPromise = client.run([{ op: 'aggregate' }], { signal: controller.signal });
    await flush();

    const runMessage = fake.sent.find((m) => m.type === MessageType.RUN);
    controller.abort();
    expect(fake.sent.some((m) => m.type === MessageType.CANCEL && m.taskId === runMessage.taskId)).toBe(true);

    fake.emit({ type: MessageType.CANCELLED, taskId: runMessage.taskId });
    await expect(runPromise).rejects.toBeInstanceOf(AnalysisAbortError);
  });

  it('T7 提交前已取消则直接拒绝且不占任务位', async () => {
    const { client } = await createReadyClient();
    const controller = new AbortController();
    controller.abort();

    await expect(client.run([], { signal: controller.signal })).rejects.toBeInstanceOf(AnalysisAbortError);
    expect(client.pendingTasks).toBe(0);
  });

  it('T8 未初始化就提交会给出明确提示', async () => {
    const fake = createFakeWorker();
    const client = createAnalysisClient({ createWorker: () => fake });
    await expect(client.run([])).rejects.toThrow(/init/);
  });

  it('T9 terminate 会拒绝未完成任务并终止线程', async () => {
    const { client, fake } = await createReadyClient();
    const runPromise = client.run([]);
    await flush();
    expect(client.pendingTasks).toBe(1);

    client.terminate();
    await expect(runPromise).rejects.toThrow(/已释放/);
    expect(fake.terminated).toBe(true);
    expect(client.pendingTasks).toBe(0);
  });

  it('T10 任务完成后不残留', async () => {
    const { client, fake } = await createReadyClient();
    const runPromise = client.run([]);
    await flush();

    const runMessage = fake.sent.find((m) => m.type === MessageType.RUN);
    fake.emit({ type: MessageType.RESULT, taskId: runMessage.taskId, payload: { kind: 'table', data: {} } });
    await runPromise;

    expect(client.pendingTasks).toBe(0);
  });

  it('T11 dispose 会先通知 Worker 再终止', async () => {
    const { client, fake } = await createReadyClient();
    client.dispose();
    expect(fake.sent.some((m) => m.type === MessageType.DISPOSE)).toBe(true);
    expect(fake.terminated).toBe(true);
  });

  it('T12 分段执行时把起始数据随任务一起提交', async () => {
    const { client, fake } = await createReadyClient([{ id: 'a' }]);
    const source = { features: [{ id: 'b' }], count: 1 };
    client.run([{ op: 'aggregate' }], { source });
    await flush();

    const runMessage = fake.sent.find((m) => m.type === MessageType.RUN);
    expect(runMessage.payload.source).toEqual(source);
  });
});
