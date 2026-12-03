// 节点剪贴板：复制/剪切/粘贴，粘贴时重新分配 id，避免与现有节点冲突
import { cloneDocument, cloneWithNewIds } from '../core/tree';

export function createClipboard({ store, commands, selection, registry }) {
  // 剪贴板内容归属当前编辑器实例，切换模式不会丢
  let buffer = [];

  // 收集可复制的节点：排除根节点，并跳过已被其它选中项包含的子节点
  function collect(ids = []) {
    const list = [];
    for (const id of ids) {
      if (!id || id === store.root.id) continue;
      const target = store.find(id);
      if (!target || !target.parentId) continue;
      let cursor = target.parentId;
      let covered = false;
      while (cursor) {
        if (ids.includes(cursor)) {
          covered = true;
          break;
        }
        cursor = store.find(cursor)?.parentId;
      }
      if (covered) continue;
      list.push(target);
    }
    // 按同级原顺序排列，粘贴后相对顺序保持不变
    return list.sort((a, b) => a.index - b.index);
  }

  // 粘贴落点：选中容器则粘进容器末尾，选中普通节点则粘到其后面，未选中则粘到页面末尾
  function resolveTarget() {
    const selectedId = selection.state.selectedId;
    const node = selectedId ? store.getNode(selectedId) : null;
    if (node) {
      const slotName = registry.get(node.type)?.container?.slots?.[0]?.name;
      if (slotName) {
        return { parentId: node.id, slotName, index: (node.slots?.[slotName] || []).length };
      }
    }
    const found = selectedId ? store.find(selectedId) : null;
    if (found?.parentId) {
      return { parentId: found.parentId, slotName: found.slotName, index: found.index + 1 };
    }
    const rootSlot = registry.get(store.root.type)?.container?.slots?.[0]?.name || 'default';
    return {
      parentId: store.root.id,
      slotName: rootSlot,
      index: (store.root.slots?.[rootSlot] || []).length,
    };
  }

  const api = {
    // 当前剪贴板中的节点数
    size() {
      return buffer.length;
    },

    hasContent() {
      return buffer.length > 0;
    },

    // 复制选中节点，返回复制数量
    copy() {
      const targets = collect(selection.state.selectedIds);
      if (!targets.length) return 0;
      buffer = targets.map((target) => {
        const copy = cloneDocument(target.node);
        // 锁定状态不随复制传播，否则粘贴出来的节点无法选中
        if (copy.meta) delete copy.meta.locked;
        return copy;
      });
      return buffer.length;
    },

    // 剪切：复制后删除原节点
    cut() {
      const targets = collect(selection.state.selectedIds);
      if (!targets.length) return 0;
      api.copy();
      commands.removeNodes(targets.map((target) => target.node.id));
      selection.clear();
      return buffer.length;
    },

    // 粘贴：整批作为一条历史记录，并选中新节点
    paste() {
      if (!buffer.length) return 0;
      const target = resolveTarget();
      if (!target) return 0;
      const copies = buffer.map((node) => cloneWithNewIds(node));
      commands.pasteNodes(target.parentId, target.slotName, copies, target.index);
      selection.select(copies[0].id);
      for (const node of copies.slice(1)) selection.select(node.id, true);
      return copies.length;
    },
  };

  return api;
}
