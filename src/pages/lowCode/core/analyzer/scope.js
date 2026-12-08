// 语义收集：从一个节点里读出"谁写数据、谁读数据、谁发消息、谁收消息"
import { OP, DATA_KIND } from '../constants';
import { normalizeChannel } from '../channel';
import { parseExpression } from '../expression';
import { collectRefsFromAst, extractExpressions } from './extract';

// 引用 id 统一拼接方式，state/source/event 共用一套命名
export function refId(scope, key) {
  return `${scope}:${key}`;
}

/**
 * 通道统一成带作用域的引用 id
 * 裸名与 page: 前缀指向同一条通道，必须在分析阶段就归一，否则会统计成两条
 */
export function channelRef(channel) {
  const info = normalizeChannel(channel);
  if (!info.valid) return null;
  return info.scope === 'container'
    ? `channel:container:${info.containerId}:${info.name}`
    : `channel:page:${info.name}`;
}

// 遍历任意结构里的字符串，回调带上字段路径，用于定位到具体配置项
function walkStrings(value, path, visit) {
  if (typeof value === 'string') {
    visit(value, path);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => walkStrings(item, `${path}[${index}]`, visit));
    return;
  }
  if (value && typeof value === 'object') {
    Object.keys(value).forEach((key) => walkStrings(value[key], `${path}.${key}`, visit));
  }
}

/**
 * 收集单个节点的读、写、发、订
 * options.locals: 父级循环下发的局部变量名（item/index 等）
 * options.manifest: 组件契约，用于识别声明为"裸表达式"的属性
 * 纯函数：只返回描述，不改动节点，便于单测与在 Worker 里复用
 */
export function collectNodeRefs(node, options = {}) {
  const reads = [];
  const writes = [];
  const emits = [];
  const subscribes = [];
  const errors = [];

  // 节点自身的循环变量对它的属性、事件同样可见
  const locals = new Set(options.locals || []);
  // data 是节点自己数据源在运行时的名字，属于节点局部变量，不进全局数据流
  locals.add('data');
  const repeat = node.repeat;
  const repeatList = typeof repeat?.list === 'string' ? repeat.list.trim() : '';
  if (repeatList) {
    locals.add(repeat.itemName || 'item');
    locals.add(repeat.indexName || 'index');
  }

  // 命中局部变量的裸标识符不算"未定义"，统一归到 local 作用域
  const classify = (ref) =>
    ref.scope === 'bare' && locals.has(ref.key)
      ? { scope: 'local', key: ref.key }
      : { scope: ref.scope, key: ref.key };

  // 记录一次表达式读取
  const pushReads = (ast, path, text) => {
    for (const ref of collectRefsFromAst(ast, [])) {
      const actual = classify(ref);
      reads.push({
        ref: refId(actual.scope, actual.key),
        scope: actual.scope,
        key: actual.key,
        path,
        text,
      });
    }
  };

  // 模板字段：解析 {{ }} 片段
  const readTemplate = (text, path) => {
    for (const item of extractExpressions(text)) {
      if (item.error) {
        errors.push({ path, text: item.text, message: item.error, offset: item.start });
        continue;
      }
      pushReads(item.ast, path, item.text);
    }
  };

  // 表达式字段：本身就是表达式，不需要花括号
  const readExpression = (expr, path) => {
    try {
      pushReads(parseExpression(expr), path, String(expr));
    } catch (error) {
      errors.push({ path, text: String(expr), message: error.message, offset: 0 });
    }
  };

  // 组件属性里的字符串都可能被当成模板解析
  walkStrings(node.props || {}, 'props', readTemplate);

  // 组件声明为裸表达式的属性（如条件容器的 when）直接按表达式解析
  const declaredExpressions = options.manifest?.analysis?.expressions || [];
  for (const item of declaredExpressions) {
    const name = typeof item === 'string' ? item : item?.prop;
    const value = name ? node.props?.[name] : null;
    if (typeof value === 'string' && value.trim()) readExpression(value, `props.${name}`);
  }

  // 循环列表本身也是表达式，数据来源要一并进图
  if (repeatList) readExpression(repeatList, 'repeat.list');

  // 组件契约声明的内部通道：组件自己会订阅/发送该属性，静态分析必须知道，
  // 否则实时折线这类"订阅型组件"会被 Lint 误判成死通道
  const declaredChannels = options.manifest?.analysis?.channels || [];
  for (const item of declaredChannels) {
    const name = typeof item === 'string' ? item : item?.prop;
    const mode = typeof item === 'string' ? 'subscribe' : item?.mode || 'subscribe';
    const value = name ? node.props?.[name] : null;
    if (typeof value !== 'string' || !value.trim()) continue;
    // 带模板的通道名静态期无法确定，交给运行时
    if (value.includes('{{')) continue;
    const ref = channelRef(value);
    if (!ref) continue;
    const record = { ref, path: `props.${name}`, channel: value };
    if (mode === 'emit') emits.push(record);
    else subscribes.push(record);
  }

  // 数据源：name 是发布出去的变量名，expr 是另一种取值来源
  if (node.data && node.data.name) {
    writes.push({ ref: refId('source', node.data.name), path: 'data.name', kind: 'source' });
  }
  if (node.data?.kind === DATA_KIND.EXPR && node.data.expr) {
    readExpression(node.data.expr, 'data.expr');
  }

  (node.events || []).forEach((binding, bindingIndex) => {
    const bindingPath = `events[${bindingIndex}]`;

    // message:xxx 绑定等价于订阅该通道
    if (typeof binding?.on === 'string' && binding.on.startsWith('message:')) {
      const ref = channelRef(binding.on.slice('message:'.length));
      if (ref) subscribes.push({ ref, path: `${bindingPath}.on`, channel: binding.on });
    }

    (binding?.actions || []).forEach((action, actionIndex) => {
      const actionPath = `${bindingPath}.actions[${actionIndex}]`;
      const payload = action?.payload || {};

      // 动作自身的写入语义
      if (action?.type === OP.SET_STATE) {
        Object.keys(payload).forEach((key) => {
          writes.push({ ref: refId('state', key), path: `${actionPath}.payload.${key}`, kind: 'state' });
        });
      }
      // emit 与 request 的 channel 都是产出方向
      if (action?.type === OP.EMIT || action?.type === OP.REQUEST) {
        const ref = channelRef(payload.channel);
        if (ref) emits.push({ ref, path: `${actionPath}.payload.channel`, channel: payload.channel });
      }

      // 动作参数里的 {{ }} 同样是读取
      walkStrings(payload, `${actionPath}.payload`, readTemplate);
    });
  });

  return { reads, writes, emits, subscribes, errors };
}
