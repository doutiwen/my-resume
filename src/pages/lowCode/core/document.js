// 文档仓库：持有文档、提供节点级订阅与变更通知
import { reactive } from 'vue';
import { cloneDocument, findNode, walk } from './tree';
import { recordBatch } from './perf';

// 浅拷贝节点：让渲染单元拿到新引用，从而只重渲染该节点
function snapshot(node) {
  return {
    ...node,
    props: node.props,
    style: node.style,
    events: node.events,
    slots: node.slots,
  };
}

export class DocumentStore {
  constructor(doc) {
    this.doc = cloneDocument(doc);
    this.listeners = new Map(); // nodeId -> Set<handler>
    this.version = 0;
    // 响应式版本号：编辑器据此刷新选中框、图层等派生视图
    this.meta = reactive({ version: 0 });
  }

  get root() {
    return this.doc;
  }

  find(id) {
    return findNode(this.doc, id);
  }

  getNode(id) {
    return findNode(this.doc, id)?.node || null;
  }

  getSnapshot(id) {
    const node = this.getNode(id);
    return node ? snapshot(node) : null;
  }

  // 订阅单个节点，返回取消订阅函数
  subscribe(id, handler) {
    if (!this.listeners.has(id)) this.listeners.set(id, new Set());
    this.listeners.get(id).add(handler);
    return () => {
      const set = this.listeners.get(id);
      if (!set) return;
      set.delete(handler);
      if (!set.size) this.listeners.delete(id);
    };
  }

  // 精准通知：只把变更推给订阅了这些节点的渲染单元
  notify(ids) {
    const unique = [...new Set(ids)].filter(Boolean);
    recordBatch(unique);
    for (const id of unique) {
      const handlers = this.listeners.get(id);
      if (!handlers) continue;
      const next = this.getSnapshot(id);
      for (const handler of handlers) handler(next);
    }
  }

  /**
   * 变更入口
   * mutator 就地修改文档并返回受影响的节点 id
   */
  commit(mutator) {
    const affected = mutator(this.doc) || [];
    this.version += 1;
    this.meta.version = this.version;
    this.notify(affected);
    return affected;
  }

  // 整份替换：导入 JSON、加载模板
  replace(doc) {
    this.doc = cloneDocument(doc);
    this.version += 1;
    this.meta.version = this.version;
    const ids = [];
    walk(this.doc, (node) => ids.push(node.id));
    this.notify(ids);
    return ids;
  }
}
