// DSL 诊断：在静态引用图（analyze）之上跑规则，输出可定位、可自动修复的问题
// 只读文档、不执行表达式、不触碰 DOM，因此可以在编辑期、构建期或 Worker 里跑
import { OP } from '../constants';
import { walk } from '../tree';
import { analyze } from './graph';

/**
 * 规则元信息
 * level 决定问题严重度，title 供面板分组展示，不必从 message 里反推
 */
export const RULES = Object.freeze({
  'expression-syntax': { title: '表达式语法错误', level: 'error' },
  'dangling-target': { title: '动作指向不存在的节点', level: 'error' },
  'unknown-variable': { title: '引用未知变量', level: 'warning' },
  'undefined-state': { title: '读取未定义的状态', level: 'warning' },
  'undefined-source': { title: '读取不存在的数据源', level: 'warning' },
  'duplicate-source': { title: '同名数据源配置不一致', level: 'warning' },
  'dead-channel': { title: '通道无人接收', level: 'warning' },
  'orphan-channel': { title: '通道无人发送', level: 'warning' },
});

/**
 * 解析字段路径
 * 支持 "props.text" 与 "events[0].actions[0].payload.keyword" 两种写法，
 * 解析结果直接用作自动修复时的读写路径
 */
export function parseFieldPath(path) {
  const segments = [];
  const parts = String(path || '').split('.');
  for (const part of parts) {
    if (!part) continue;
    const match = part.match(/^([^[]+)((?:\[\d+\])*)$/);
    if (!match) {
      segments.push(part);
      continue;
    }
    segments.push(match[1]);
    const indexes = match[2].match(/\d+/g) || [];
    indexes.forEach((index) => segments.push(Number(index)));
  }
  return segments;
}

// 按路径读取，路径失效时返回 null，避免修复过程抛异常
export function readAtPath(root, segments) {
  let cursor = root;
  for (const key of segments) {
    if (cursor == null) return null;
    cursor = cursor[key];
  }
  return cursor == null ? null : cursor;
}

// 建立 id → 节点 / id → 文档路径的索引，问题定位与面板跳转都靠它
function indexDocument(doc) {
  const nodes = new Map();
  const paths = new Map();

  const visit = (node, path) => {
    if (!node || !node.id) return;
    nodes.set(node.id, node);
    paths.set(node.id, path);
    const slots = node.slots || {};
    for (const slotName of Object.keys(slots)) {
      (slots[slotName] || []).forEach((child, index) => {
        visit(child, `${path}.slots.${slotName}[${index}]`);
      });
    }
  };
  visit(doc, 'root');
  return { nodes, paths };
}

// 同名数据源的配置指纹：一致说明是有意复用同一份数据源，不算冲突
function sourceConfigKey(node) {
  const binding = node?.data || {};
  return JSON.stringify([
    binding.kind || '',
    binding.url || '',
    binding.method || '',
    binding.params || null,
    binding.headers || null,
    binding.pick || '',
    binding.value ?? null,
    binding.expr || '',
  ]);
}

function sameSourceConfig(nodes, ids) {
  const keys = ids.map((id) => sourceConfigKey(nodes.get(id)));
  return keys.every((key) => key === keys[0]);
}

/**
 * 诊断整份文档
 * options.analysis 可复用已算好的引用图；options.registry 用于读取组件契约
 * 返回 { issues, analysis, counts }，issues 已按"错误优先"排序
 */
export function lint(doc, options = {}) {
  const analysis = options.analysis || analyze(doc, { registry: options.registry });
  const { nodes, paths } = indexDocument(doc);
  const ids = new Set(nodes.keys());
  const issues = [];

  const push = (issue) => {
    const meta = RULES[issue.rule] || {};
    issues.push({ level: meta.level || 'warning', fixable: false, ...issue });
  };
  const pathOf = (id) => paths.get(id) || 'root';
  const typeOf = (id) => nodes.get(id)?.type || id;
  const typesOf = (list) => list.map(typeOf).join('、');

  // ① 表达式语法：解析阶段已经定位到节点与字段，这里补上文档路径与修复信息
  analysis.errors.forEach((error) => {
    const node = nodes.get(error.nodeId);
    const segments = parseFieldPath(error.path);
    const value = node ? readAtPath(node, segments) : null;
    const offset = error.offset || 0;
    // 只有"写在模板字符串里"的错误才能安全降级为纯文本，裸表达式字段只报不修
    const inTemplate =
      typeof value === 'string' &&
      value.lastIndexOf('{{', offset) >= 0 &&
      value.indexOf('}}', offset) > offset;

    push({
      rule: 'expression-syntax',
      nodeId: error.nodeId,
      path: `${pathOf(error.nodeId)}.${error.path}`,
      message: `表达式「${error.text}」无法解析：${error.message}`,
      fixable: inTemplate,
      data: { fieldPath: error.path, offset, text: error.text },
    });
  });

  // ② 悬空 target：setProps 指向的节点可能已经被删除，动作会静默失效
  walk(doc, (node) => {
    (node.events || []).forEach((binding, bindingIndex) => {
      (binding?.actions || []).forEach((action, actionIndex) => {
        if (action?.type !== OP.SET_PROPS || !action.target) return;
        if (ids.has(action.target)) return;
        push({
          rule: 'dangling-target',
          nodeId: node.id,
          path: `${pathOf(node.id)}.events[${bindingIndex}].actions[${actionIndex}].target`,
          message: `动作指向的节点 ${action.target} 不存在，点击后不会有任何效果`,
          fixable: true,
          data: { nodeId: node.id, bindingIndex, actionIndex },
        });
      });
    });
  });

  // ③ 引用级规则：直接复用引用图里的生产方 / 消费方
  Object.entries(analysis.byRef).forEach(([ref, info]) => {
    const [kind, ...rest] = ref.split(':');
    const key = rest.join(':');
    const consumerId = info.consumers[0];

    // 页面状态：没有写入方又没有初始值时，运行时永远取到 undefined
    if (kind === 'state') {
      if (!key || key === '*') return;
      const hasInitial = Object.prototype.hasOwnProperty.call(doc.state || {}, key);
      if (info.producers.length || hasInitial) return;
      push({
        rule: 'undefined-state',
        nodeId: consumerId,
        path: pathOf(consumerId),
        message: `state.${key} 被 ${info.consumers.length} 个节点读取，但既没有节点写入，也没有初始值`,
        fixable: true,
        data: { key },
      });
      return;
    }

    // 数据源：读取方存在但没有发布方，或者多个节点抢同一个名字
    if (kind === 'source') {
      if (!info.producers.length) {
        push({
          rule: 'undefined-source',
          nodeId: consumerId,
          path: pathOf(consumerId),
          message: `sources.${key} 被读取，但没有任何节点发布这个数据源`,
        });
      } else if (info.producers.length > 1 && !sameSourceConfig(nodes, info.producers)) {
        push({
          rule: 'duplicate-source',
          nodeId: info.producers[0],
          path: pathOf(info.producers[0]),
          message: `数据源 ${key} 同时由 ${info.producers.length} 个节点发布，且配置不一致（${typesOf(info.producers)}），后渲染的会覆盖先渲染的`,
        });
      }
      return;
    }

    // 消息通道：只有一侧存在，等于消息发出去没人收，或者有人在等没人发
    if (kind === 'channel') {
      if (info.producers.length && !info.consumers.length) {
        push({
          rule: 'dead-channel',
          nodeId: info.producers[0],
          path: pathOf(info.producers[0]),
          message: `通道 ${key} 有发送方（${typesOf(info.producers)}），但没有接收方，消息会石沉大海`,
        });
      } else if (!info.producers.length && info.consumers.length) {
        push({
          rule: 'orphan-channel',
          nodeId: consumerId,
          path: pathOf(consumerId),
          message: `通道 ${key} 有接收方（${typesOf(info.consumers)}），但没有任何发送方，这段交互永远不会触发`,
        });
      }
      return;
    }

    // 裸标识符既不是局部变量也没有命名空间，运行时一定取不到值
    if (kind === 'bare') {
      push({
        rule: 'unknown-variable',
        nodeId: consumerId,
        path: pathOf(consumerId),
        message: `未知变量 ${key}：表达式只能引用 state / sources / event、循环变量或节点 data`,
      });
    }
  });

  // 错误优先，其次按文档位置排序，保证面板顺序稳定
  const rank = { error: 0, warning: 1 };
  issues.sort((a, b) => (rank[a.level] - rank[b.level]) || a.path.localeCompare(b.path));

  const counts = {
    error: issues.filter((item) => item.level === 'error').length,
    warning: issues.filter((item) => item.level === 'warning').length,
    fixable: issues.filter((item) => item.fixable).length,
  };

  return { issues, analysis, counts };
}
