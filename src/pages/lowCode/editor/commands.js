// 所有文档改动都通过命令完成：可撤销、可合并、可映射成动作列表
import { findNode, insertNode, moveNode, removeNode } from '../core/tree';

// 生成一条属性更新命令，只记录被改动字段的前后值
function buildUpdateCommand(store, nodeId, section, patch, label) {
  const node = store.getNode(nodeId);
  if (!node) return null;
  const before = {};
  const keys = Object.keys(patch);
  for (const key of keys) before[key] = node[section]?.[key];

  const apply = (values) =>
    store.commit((doc) => {
      const target = findNode(doc, nodeId)?.node;
      if (!target) return [];
      target[section] = { ...target[section], ...values };
      return [nodeId];
    });

  return {
    label,
    mergeKey: `${nodeId}:${section}:${keys.join(',')}`,
    undo: () => apply(before),
    redo: () => apply(patch),
  };
}

export function createCommands(store, history) {
  // 撤销/重做时直接改文档，不再入历史
  const run = (command) => history.execute(command);

  return {
    // 新增节点
    addNode(parentId, slotName, node, index = -1) {
      const command = {
        label: `添加 ${node.type}`,
        undo: () => {
          store.commit((doc) => removeNode(doc, node.id).affected);
        },
        redo: () => {
          store.commit((doc) => insertNode(doc, parentId, slotName, node, index));
        },
      };
      run(command);
    },

    // 删除节点
    removeNode(nodeId) {
      const target = store.find(nodeId);
      if (!target || !target.parentId) return;
      // 锁定节点不允许删除
      if (target.node.meta?.locked) return;
      const { parentId, slotName, index, node } = target;
      const command = {
        label: `删除 ${node.type}`,
        undo: () => {
          store.commit((doc) => insertNode(doc, parentId, slotName, node, index));
        },
        redo: () => {
          store.commit((doc) => removeNode(doc, nodeId).affected);
        },
      };
      run(command);
    },

    // 移动节点
    moveNode(nodeId, parentId, slotName, index) {
      const target = store.find(nodeId);
      if (!target || !target.parentId) return;
      const from = { parentId: target.parentId, slotName: target.slotName, index: target.index };
      const command = {
        label: '移动节点',
        undo: () => {
          store.commit((doc) => moveNode(doc, nodeId, from.parentId, from.slotName, from.index));
        },
        redo: () => {
          store.commit((doc) => moveNode(doc, nodeId, parentId, slotName, index));
        },
      };
      run(command);
    },

    // 更新 props
    updateProps(nodeId, patch) {
      const command = buildUpdateCommand(store, nodeId, 'props', patch, '修改内容');
      if (command) run(command);
    },

    // 更新 style
    updateStyle(nodeId, patch) {
      const command = buildUpdateCommand(store, nodeId, 'style', patch, '修改样式');
      if (command) run(command);
    },

    // 更新事件（整组替换）
    updateEvents(nodeId, events) {
      const node = store.getNode(nodeId);
      if (!node) return;
      const before = node.events;
      const command = {
        label: '修改交互',
        undo: () => {
          store.commit((doc) => {
            const target = findNode(doc, nodeId)?.node;
            if (!target) return [];
            target.events = before;
            return [nodeId];
          });
        },
        redo: () => {
          store.commit((doc) => {
            const target = findNode(doc, nodeId)?.node;
            if (!target) return [];
            target.events = events;
            return [nodeId];
          });
        },
      };
      run(command);
    },

    // 更新数据绑定
    updateData(nodeId, data) {
      const node = store.getNode(nodeId);
      if (!node) return;
      const before = node.data;
      const command = {
        label: '修改数据',
        undo: () => {
          store.commit((doc) => {
            const target = findNode(doc, nodeId)?.node;
            if (!target) return [];
            target.data = before;
            return [nodeId];
          });
        },
        redo: () => {
          store.commit((doc) => {
            const target = findNode(doc, nodeId)?.node;
            if (!target) return [];
            target.data = data;
            return [nodeId];
          });
        },
      };
      run(command);
    },

    // 更新循环配置（repeat）：传 null 表示取消循环
    updateRepeat(nodeId, repeat) {
      const node = store.getNode(nodeId);
      if (!node) return;
      const before = node.repeat;
      const apply = (value) =>
        store.commit((doc) => {
          const target = findNode(doc, nodeId)?.node;
          if (!target) return [];
          if (value) target.repeat = value;
          else delete target.repeat;
          return [nodeId];
        });
      run({
        label: repeat ? '配置循环' : '取消循环',
        mergeKey: `repeat:${nodeId}`,
        undo: () => apply(before),
        redo: () => apply(repeat),
      });
    },

    // 批量删除：跳过根节点与被其它选中项包含的子节点
    removeNodes(ids) {
      const rootId = store.root.id;
      const targets = [];
      for (const id of ids) {
        if (!id || id === rootId) continue;
        const target = store.find(id);
        if (!target || !target.parentId) continue;
        // 锁定节点跳过
        if (target.node.meta?.locked) continue;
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
        targets.push({
          id,
          parentId: target.parentId,
          slotName: target.slotName,
          index: target.index,
          node: JSON.parse(JSON.stringify(target.node)),
        });
      }
      if (!targets.length) return;

      // 按原下标升序恢复，保证多节点撤销后顺序正确
      const ordered = [...targets].sort((a, b) => a.index - b.index);
      const command = {
        label: `删除 ${ordered.length} 个节点`,
        undo: () => {
          for (const item of ordered) {
            store.commit((doc) => insertNode(doc, item.parentId, item.slotName, item.node, item.index));
          }
        },
        redo: () => {
          for (const item of targets) {
            store.commit((doc) => removeNode(doc, item.id).affected);
          }
        },
      };
      run(command);
    },

    // 批量插入（粘贴）：整批只产生一条历史记录
    pasteNodes(parentId, slotName, nodes, index = -1) {
      if (!nodes || !nodes.length) return;
      const command = {
        label: `粘贴 ${nodes.length} 个节点`,
        undo: () => {
          for (const node of nodes) {
            store.commit((doc) => removeNode(doc, node.id).affected);
          }
        },
        redo: () => {
          nodes.forEach((node, offset) => {
            const at = index < 0 ? -1 : index + offset;
            store.commit((doc) => insertNode(doc, parentId, slotName, node, at));
          });
        },
      };
      run(command);
    },

    // 更新基础信息：名称、锁定、隐藏
    updateMeta(nodeId, patch) {
      const node = store.getNode(nodeId);
      if (!node) return;
      const before = { ...(node.meta || {}) };
      const after = { ...before, ...patch };
      const apply = (meta) =>
        store.commit((doc) => {
          const target = findNode(doc, nodeId)?.node;
          if (!target) return [];
          target.meta = meta;
          return [nodeId];
        });
      run({
        label: '修改基础信息',
        mergeKey: `meta:${nodeId}:${Object.keys(patch).join(',')}`,
        undo: () => apply(before),
        redo: () => apply(after),
      });
    },

    // 更新页面初始状态（仅根节点使用）
    updatePageState(nextState) {
      const before = store.root.state || {};
      const apply = (state) =>
        store.commit((doc) => {
          doc.state = state;
          return [doc.id];
        });
      run({
        label: '修改页面状态',
        mergeKey: 'pageState',
        undo: () => apply(before),
        redo: () => apply(nextState),
      });
    },

    // 整份替换：导入 JSON、加载模板
    replaceDocument(doc, label = '替换文档') {
      const before = store.root;
      const command = {
        label,
        undo: () => store.replace(before),
        redo: () => store.replace(doc),
      };
      run(command);
    },
  };
}
