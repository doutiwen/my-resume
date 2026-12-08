// 局部作用域：repeat 下发的 item/index 需要同时作用于模板取值、条件求值与动作参数
// 这里只做"作用域包装"，组件本身不需要知道变量来自循环

/**
 * 合并两层作用域
 * 后者优先，保证内层循环的 item 可以覆盖外层同名变量
 */
export function mergeScope(base, extra) {
  if (!base) return extra || null;
  if (!extra) return base;
  return { ...base, ...extra };
}

/**
 * 生成带局部变量的上下文
 * 没有局部变量时直接返回原对象，避免产生无谓的新引用
 */
export function createScopedContext(ctx, local) {
  if (!ctx || !local || !Object.keys(local).length) return ctx;
  return {
    ...ctx,
    // 组件调用 ctx.expr / ctx.evaluate 时自动带上 item / index
    expr: (template, scope) => ctx.expr(template, mergeScope(local, scope)),
    evaluate: (expression, scope) => ctx.evaluate(expression, mergeScope(local, scope)),
  };
}

/**
 * 读取节点的循环配置
 * list 为空说明没有启用循环，返回 null 让渲染回到普通分支
 */
export function readRepeat(node) {
  const repeat = node?.repeat;
  if (!repeat || typeof repeat.list !== 'string' || !repeat.list.trim()) return null;
  return {
    list: repeat.list,
    itemName: repeat.itemName || 'item',
    indexName: repeat.indexName || 'index',
    keyField: repeat.keyField || 'id',
  };
}

/**
 * 求值循环列表
 * 表达式报错或结果不是数组时按空列表处理，避免一个节点把整页渲染打断
 */
export function resolveRepeatList(config, ctx, data) {
  if (!config || !ctx?.evaluate) return [];
  const value = ctx.evaluate(config.list, { data });
  return Array.isArray(value) ? value : [];
}

/**
 * 构造单份数据的局部变量
 * 名称来自配置，因此 itemName 可以改成 row 之类更贴合业务的写法
 */
export function createRepeatLocal(config, item, index, outer = null) {
  return mergeScope(outer, {
    [config.itemName]: item,
    [config.indexName]: index,
  });
}

/**
 * 生成稳定 key
 * 优先取 keyField，缺失时退回下标，保证列表重排时尽可能复用节点
 */
export function repeatKey(config, item, index) {
  const value = item == null ? undefined : item[config.keyField];
  return value == null ? index : value;
}
