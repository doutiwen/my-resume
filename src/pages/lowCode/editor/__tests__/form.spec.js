// 表单闭环回归：事件载荷进入动作、请求体与查询参数
import { afterEach, describe, expect, it, vi } from 'vitest';
import { triggerNodeEvent } from '../../core/action';
import { createContext } from '../../core/context';
import { DocumentStore } from '../../core/document';
import { createRequest } from '../request';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('表单事件载荷', () => {
  it('submit 的 values 可以在动作参数里读取', () => {
    const doc = {
      id: 'root',
      type: 'LcPage',
      version: 1,
      props: {},
      style: {},
      events: [],
      slots: {
        default: [
          {
            id: 'form',
            type: 'LcForm',
            version: 1,
            props: {},
            style: {},
            events: [
              {
                on: 'submit',
                actions: [
                  { type: 'setState', payload: { name: '{{ event.values.name }}' } },
                ],
              },
            ],
            slots: { default: [] },
          },
        ],
      },
    };

    const store = new DocumentStore(doc);
    const state = {};
    const context = createContext({
      state,
      setState: (patch) => Object.assign(state, patch),
    });

    triggerNodeEvent(store.getNode('form'), 'submit', store, context, null, {
      values: { name: 'Ada' },
    });

    expect(state.name).toBe('Ada');
  });
});

describe('请求能力', () => {
  it('POST 自动序列化 JSON 请求体', async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const request = createRequest({ timeout: 1000 });
    const result = await request({
      url: '/api/form',
      method: 'POST',
      body: { name: 'Ada', role: 'pm' },
    });

    expect(result).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/form',
      expect.objectContaining({
        method: 'POST',
        body: '{"name":"Ada","role":"pm"}',
        headers: { 'Content-Type': 'application/json' },
      }),
    );
  });

  it('GET 把 params 拼到查询串', async () => {
    const fetchMock = vi.fn(async () => {
      return new Response('ok', { status: 200, headers: { 'content-type': 'text/plain' } });
    });
    vi.stubGlobal('fetch', fetchMock);

    const request = createRequest({ timeout: 1000 });
    await request({ url: '/api/form', params: { q: 'a b' } });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/form?q=a+b',
      expect.objectContaining({ method: 'GET' }),
    );
  });
});
