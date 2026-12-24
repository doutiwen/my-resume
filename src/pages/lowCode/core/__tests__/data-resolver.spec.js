// 数据源集中处理：相同请求在页面内只发一次，失败不缓存，刷新可绕过
import { describe, expect, it, vi } from 'vitest';
import { resolveNodeData } from '../data-resolver';

function makeCtx(handler) {
  return { request: vi.fn(handler), requestCache: new Map(), evaluate: () => null };
}

const BINDING = {
  kind: 'http',
  url: '/api/orders',
  method: 'GET',
  params: { page: '1' },
  headers: { Authorization: 'Bearer t' },
  pick: 'data.list',
};

describe('HTTP 数据源去重', () => {
  it('相同配置只打一次接口，两个节点拿到同一份结果', async () => {
    const ctx = makeCtx(async () => ({ data: { list: [1, 2] } }));
    const [first, second] = await Promise.all([
      resolveNodeData(BINDING, ctx),
      resolveNodeData({ ...BINDING }, ctx),
    ]);
    expect(ctx.request).toHaveBeenCalledTimes(1);
    expect(first.data).toEqual([1, 2]);
    expect(second.data).toEqual([1, 2]);
  });

  it('配置不同（地址或参数）会各自请求', async () => {
    const ctx = makeCtx(async () => ({ data: { list: [] } }));
    await resolveNodeData(BINDING, ctx);
    await resolveNodeData({ ...BINDING, params: { page: '2' } }, ctx);
    expect(ctx.request).toHaveBeenCalledTimes(2);
  });

  it('force 跳过缓存，用于手动刷新', async () => {
    const ctx = makeCtx(async () => ({ data: { list: [] } }));
    await resolveNodeData(BINDING, ctx);
    await resolveNodeData(BINDING, ctx, {}, { force: true });
    expect(ctx.request).toHaveBeenCalledTimes(2);
  });

  it('失败不写缓存，下一次还能重试', async () => {
    const ctx = makeCtx(async () => {
      throw new Error('boom');
    });
    await expect(resolveNodeData(BINDING, ctx)).rejects.toThrow('boom');
    await expect(resolveNodeData(BINDING, ctx)).rejects.toThrow('boom');
    expect(ctx.request).toHaveBeenCalledTimes(2);
  });

  it('没有注入缓存时退化为每次都请求', async () => {
    const ctx = { request: vi.fn(async () => ({ data: { list: [] } })), evaluate: () => null };
    await resolveNodeData(BINDING, ctx);
    await resolveNodeData(BINDING, ctx);
    expect(ctx.request).toHaveBeenCalledTimes(2);
  });
});
