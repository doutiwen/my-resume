// 文档树操作：就地修改 + 返回受影响的节点 id 列表，供精准通知使用

let idSeq = 0;

// 生成稳定 id：一旦写入文档就不再变化
export function createId(prefix = 'n') {
  idSeq += 1;
  return `${prefix}_${Date.now().toString(36)}_${idSeq.toString(36)}`;
}

// 深度优先遍历，回调带父级信息
export function walk(node, visit, parentInfo = null) {
  if (!node) return;
  visit(node, parentInfo);
  const slots = node.slots || {};
  for (const slotName of Object.keys(slots)) {
    const children = slots[slotName] || [];
    children.forEach((child, index) => {
      walk(child, visit, { parentId: node.id, slotName, index });
    });
  }
}

// 查找节点及其位置
export function findNode(doc, id) {
  let result = null;
  walk(doc, (node, parentInfo) => {
    if (result) return;
    if (node.id === id) {
      result = { node, ...(parentInfo || {}) };
    }
  });
  return result;
}

// 收起子节点时收集全部 id，便于整棵子树通知
export function collectIds(node, ids = []) {
  if (!node) return ids;
  ids.push(node.id);
  const slots = node.slots || {};
  for (const slotName of Object.keys(slots)) {
    for (const child of slots[slotName] || []) collectIds(child, ids);
  }
  return ids;
}

// 插入子节点，返回受影响的 id 列表
export function insertNode(doc, parentId, slotName, node, index = -1) {
  const target = findNode(doc, parentId);
  if (!target) throw new Error(`[lc] 找不到父节点: ${parentId}`);
  const parent = target.node;
  if (!parent.slots) parent.slots = {};
  if (!parent.slots[slotName]) parent.slots[slotName] = [];
  const list = parent.slots[slotName];
  const at = index < 0 || index > list.length ? list.length : index;
  list.splice(at, 0, node);
  return [parentId, node.id];
}

// 移除节点，返回被移除的节点与受影响 id
export function removeNode(doc, id) {
  const target = findNode(doc, id);
  if (!target || !target.parentId) return { removed: null, affected: [] };
  const parent = findNode(doc, target.parentId).node;
  const list = parent.slots[target.slotName];
  const [removed] = list.splice(target.index, 1);
  return { removed, affected: [target.parentId, id] };
}

// 移动节点：先摘除再插入，返回受影响 id
export function moveNode(doc, id, parentId, slotName, index = -1) {
  if (id === parentId) throw new Error('[lc] 不能把节点移动到自身内部');
  const target = findNode(doc, id);
  if (!target) throw new Error(`[lc] 找不到节点: ${id}`);
  const fromParentId = target.parentId;
  const fromSlot = target.slotName;
  const fromIndex = target.index;

  const parent = findNode(doc, parentId)?.node;
  if (!parent) throw new Error(`[lc] 找不到目标父节点: ${parentId}`);

  const fromList = findNode(doc, fromParentId).node.slots[fromSlot];
  const [moved] = fromList.splice(fromIndex, 1);

  if (!parent.slots) parent.slots = {};
  if (!parent.slots[slotName]) parent.slots[slotName] = [];
  const toList = parent.slots[slotName];
  // 同一列表内移动时，前面摘除会让下标前移，需要修正
  let at = index;
  if (fromParentId === parentId && fromSlot === slotName) {
    at = index < 0 ? toList.length : Math.min(index, toList.length);
  } else {
    at = index < 0 || index > toList.length ? toList.length : index;
  }
  toList.splice(at, 0, moved);

  const affected = [id, fromParentId, parentId];
  return [...new Set(affected)];
}

// 深拷贝文档，用于导出、模板、历史快照
export function cloneDocument(doc) {
  if (typeof structuredClone === 'function') return structuredClone(doc);
  return JSON.parse(JSON.stringify(doc));
}

// 复制节点及其整棵子树，并重新分配 id（用于 Ctrl+D 复制）
export function cloneWithNewIds(node) {
  const copy = cloneDocument(node);
  const reassign = (current) => {
    current.id = createId();
    const slots = current.slots || {};
    for (const slotName of Object.keys(slots)) {
      for (const child of slots[slotName] || []) reassign(child);
    }
  };
  reassign(copy);
  return copy;
}

