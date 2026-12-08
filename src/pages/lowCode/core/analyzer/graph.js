// 数据流图：把节点的读写关系拼成有向图，并提供上下游查询
import { collectNodeRefs } from './scope';

// 虚拟节点类型：不属于文档树，但参与数据流
const REF_KIND = {
  state: 'state',
  source: 'source',
  event: 'event',
  channel: 'channel',
  bare: 'bare',
};

/**
 * 分析整份文档
 * options.registry 用于读取组件契约（裸表达式属性声明）
 * 返回纯数据结构，不依赖 store / Vue，可直接序列化或在 Worker 中执行
 */
export function analyze(doc, options = {}) {
  const registry = options.registry || null;
  const records = [];
  const errors = [];

  // 第一步：逐节点收集语义；循环体内的 item/index 属于局部作用域，需要向下传递
  const visit = (node, locals) => {
    if (!node || !node.id) return;
    const manifest = registry?.get ? registry.get(node.type) : null;
    const info = collectNodeRefs(node, { locals, manifest });
    records.push({ id: node.id, type: node.type, info });
    info.errors.forEach((error) => errors.push({ nodeId: node.id, ...error }));

    // 子节点继承本节点的循环变量
    const childLocals = new Set(locals);
    const list = typeof node.repeat?.list === 'string' ? node.repeat.list.trim() : '';
    if (list) {
      childLocals.add(node.repeat.itemName || 'item');
      childLocals.add(node.repeat.indexName || 'index');
    }

    const slots = node.slots || {};
    for (const slotName of Object.keys(slots)) {
      for (const child of slots[slotName] || []) visit(child, childLocals);
    }
  };
  visit(doc, new Set());

  // 第二步：建节点与边
  const nodeMap = new Map();
  const edges = [];
  const seenEdge = new Set();

  const addRefNode = (ref, label) => {
    if (nodeMap.has(ref)) return;
    // 引用 id 形如 "state:keyword"，前缀即虚拟节点类型
    const kind = REF_KIND[ref.split(':')[0]] || 'ref';
    nodeMap.set(ref, { id: ref, kind, label });
  };

  const addEdge = (from, to, kind) => {
    const key = `${from}->${to}:${kind}`;
    if (seenEdge.has(key)) return;
    seenEdge.add(key);
    edges.push({ from, to, kind });
  };

  records.forEach((record) => {
    if (!nodeMap.has(record.id)) {
      nodeMap.set(record.id, { id: record.id, kind: 'node', type: record.type, label: record.type });
    }
  });

  records.forEach((record) => {
    record.info.writes.forEach((write) => {
      addRefNode(write.ref, write.ref);
      addEdge(record.id, write.ref, 'write');
    });
    record.info.reads.forEach((read) => {
      // 局部变量只在循环体内有意义，不进数据流图
      if (read.scope === 'local') return;
      addRefNode(read.ref, read.ref);
      addEdge(read.ref, record.id, 'read');
    });
    record.info.emits.forEach((emit) => {
      addRefNode(emit.ref, emit.channel);
      addEdge(record.id, emit.ref, 'emit');
    });
    record.info.subscribes.forEach((subscribe) => {
      addRefNode(subscribe.ref, subscribe.channel);
      addEdge(subscribe.ref, record.id, 'subscribe');
    });
  });

  // 第三步：邻接表，供上下游遍历
  const out = {};
  const inn = {};
  nodeMap.forEach((_, id) => {
    out[id] = [];
    inn[id] = [];
  });
  edges.forEach((edge) => {
    out[edge.from].push(edge.to);
    inn[edge.to].push(edge.from);
  });

  // 第四步：按引用聚合生产方与消费方，这是 Lint 与面板的主要输入
  const byRef = {};
  nodeMap.forEach((entry, id) => {
    if (entry.kind === 'node') return;
    byRef[id] = {
      kind: entry.kind,
      producers: [...new Set(inn[id])],
      consumers: [...new Set(out[id])],
    };
  });

  return {
    nodes: [...nodeMap.values()],
    edges,
    byRef,
    errors,
    out,
    inn,
  };
}

/**
 * 沿边遍历
 * direction 为 down 时看下游（数据流向），up 时看上游（数据来源）
 */
export function traverse(analysis, startId, direction = 'down', maxDepth = 8) {
  const adjacency = direction === 'up' ? analysis.inn : analysis.out;
  if (!adjacency) return [];

  const visited = new Set();
  const result = [];
  const queue = [{ id: startId, depth: 0 }];

  while (queue.length) {
    const { id, depth } = queue.shift();
    if (depth >= maxDepth) continue;

    (adjacency[id] || []).forEach((nextId) => {
      if (nextId === startId || visited.has(nextId)) return;
      visited.add(nextId);
      result.push(nextId);
      queue.push({ id: nextId, depth: depth + 1 });
    });
  }

  return result;
}

// 只保留文档节点，供"影响面"这类需要落到具体组件上的场景使用
export function impact(analysis, nodeId, direction = 'down') {
  const kinds = new Map(analysis.nodes.map((item) => [item.id, item.kind]));
  return traverse(analysis, nodeId, direction).filter((id) => kinds.get(id) === 'node');
}
