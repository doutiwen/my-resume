// 节点数据解析：静态值、表达式、HTTP 三种来源统一出口
export async function resolveNodeData(binding, ctx, scope = {}) {
  if (!binding) return { status: 'idle', data: null };

  if (binding.kind === 'static') {
    return { status: 'success', data: binding.value };
  }

  if (binding.kind === 'expr') {
    return { status: 'success', data: ctx.evaluate(binding.expr, scope) };
  }

  if (binding.kind === 'http') {
    if (!binding.url) throw new Error('数据源缺少接口地址');
    const data = await ctx.request({
      url: binding.url,
      method: binding.method || 'GET',
      params: binding.params,
    });
    return { status: 'success', data };
  }

  return { status: 'idle', data: null };
}
