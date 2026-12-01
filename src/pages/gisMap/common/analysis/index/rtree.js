/**
 * 轻量 R-tree
 * - 批量构建：STR（Sort-Tile-Recursive），比逐个插入快一个数量级
 * - 增量插入：最小外扩选择子树 + 二次分裂（Quadratic Split）
 * - 查询：包围盒范围查询、kNN（最佳优先 + 最小堆）
 * - 节点只存 bbox 与 id，结构为纯对象，可直接结构化克隆后传给 Worker
 */
import {
  bboxArea,
  bboxContains,
  bboxDistance,
  bboxEnlargement,
  bboxFromChildren,
  bboxIntersects,
  insertSorted,
} from './bbox.js';

/** 默认单节点最大条目数；过小树深增加，过大范围查询要扫更多项 */
const DEFAULT_MAX_ENTRIES = 9;

/** 最小堆：按 dist 升序弹出，供 kNN 最佳优先搜索使用 */
class MinHeap {
  constructor() {
    this.items = [];
  }

  size() {
    return this.items.length;
  }

  push(value) {
    const items = this.items;
    items.push(value);
    let i = items.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (items[parent].dist <= items[i].dist) break;
      [items[parent], items[i]] = [items[i], items[parent]];
      i = parent;
    }
  }

  pop() {
    const items = this.items;
    if (!items.length) return undefined;
    const top = items[0];
    const last = items.pop();
    if (items.length) {
      items[0] = last;
      let i = 0;
      for (;;) {
        const left = i * 2 + 1;
        const right = left + 1;
        let smallest = i;
        if (left < items.length && items[left].dist < items[smallest].dist) smallest = left;
        if (right < items.length && items[right].dist < items[smallest].dist) smallest = right;
        if (smallest === i) break;
        [items[smallest], items[i]] = [items[i], items[smallest]];
        i = smallest;
      }
    }
    return top;
  }
}

/** 创建叶子节点 */
function makeLeaf(items) {
  return { leaf: true, children: items.slice(), bbox: bboxFromChildren(items) };
}

/** 创建内部节点 */
function makeInternal(nodes) {
  return { leaf: false, children: nodes.slice(), bbox: bboxFromChildren(nodes) };
}

/**
 * STR 分层打包：先按 x 中心切竖条，条内按 y 中心排序后切块
 * 这是 R-tree 批量装载的标准做法，产出的节点重叠远小于顺序插入
 */
function strPack(entries, maxEntries, makeNode) {
  const nodeCount = Math.ceil(entries.length / maxEntries);
  const sliceCount = Math.max(1, Math.ceil(Math.sqrt(nodeCount)));
  const sorted = entries.slice().sort((a, b) => a.bbox[0] + a.bbox[2] - (b.bbox[0] + b.bbox[2]));
  const perSlice = Math.ceil(sorted.length / sliceCount);
  const nodes = [];

  for (let i = 0; i < sorted.length; i += perSlice) {
    const slice = sorted.slice(i, i + perSlice);
    slice.sort((a, b) => a.bbox[1] + a.bbox[3] - (b.bbox[1] + b.bbox[3]));
    for (let j = 0; j < slice.length; j += maxEntries) {
      nodes.push(makeNode(slice.slice(j, j + maxEntries)));
    }
  }
  return nodes;
}

/** 二次分裂：选一对「浪费空间最大」的种子，再按最小外扩分配其余条目 */
function quadraticSplit(entries, buildNode) {
  let seedA = 0;
  let seedB = 1;
  let worst = -Infinity;

  for (let i = 0; i < entries.length; i += 1) {
    for (let j = i + 1; j < entries.length; j += 1) {
      const unionBox = [
        Math.min(entries[i].bbox[0], entries[j].bbox[0]),
        Math.min(entries[i].bbox[1], entries[j].bbox[1]),
        Math.max(entries[i].bbox[2], entries[j].bbox[2]),
        Math.max(entries[i].bbox[3], entries[j].bbox[3]),
      ];
      const waste = bboxArea(unionBox) - bboxArea(entries[i].bbox) - bboxArea(entries[j].bbox);
      if (waste > worst) {
        worst = waste;
        seedA = i;
        seedB = j;
      }
    }
  }

  const groupA = [entries[seedA]];
  const groupB = [entries[seedB]];
  let boxA = entries[seedA].bbox.slice();
  let boxB = entries[seedB].bbox.slice();

  for (let k = 0; k < entries.length; k += 1) {
    if (k === seedA || k === seedB) continue;
    const entry = entries[k];
    const costA = bboxEnlargement(boxA, entry.bbox);
    const costB = bboxEnlargement(boxB, entry.bbox);

    let toA;
    if (costA !== costB) toA = costA < costB;
    else toA = bboxArea(boxA) <= bboxArea(boxB);

    if (toA) {
      groupA.push(entry);
      boxA = [
        Math.min(boxA[0], entry.bbox[0]),
        Math.min(boxA[1], entry.bbox[1]),
        Math.max(boxA[2], entry.bbox[2]),
        Math.max(boxA[3], entry.bbox[3]),
      ];
    } else {
      groupB.push(entry);
      boxB = [
        Math.min(boxB[0], entry.bbox[0]),
        Math.min(boxB[1], entry.bbox[1]),
        Math.max(boxB[2], entry.bbox[2]),
        Math.max(boxB[3], entry.bbox[3]),
      ];
    }
  }

  return [buildNode(groupA), buildNode(groupB)];
}

/**
 * 创建 R-tree
 * @param {Array<{id: any, bbox: number[]}>} items 初始条目
 * @param {{ maxEntries?: number }} options
 */
export function createRTree(items = [], options = {}) {
  const maxEntries = options.maxEntries ?? DEFAULT_MAX_ENTRIES;

  let root = null;
  let count = 0;

  /** 递归插入；返回分裂出的兄弟节点（无分裂则返回 null） */
  function insertNode(node, item) {
    if (node.leaf) {
      node.children.push(item);
      node.bbox = bboxFromChildren(node.children);
      if (node.children.length <= maxEntries) return null;
      // 叶子溢出：二次分裂后只保留第一组
      const [first, second] = quadraticSplit(node.children, makeLeaf);
      Object.assign(node, first);
      return second;
    }

    // 选择外扩最小（并列时面积最小）的子树
    let bestIndex = 0;
    let bestCost = Infinity;
    let bestArea = Infinity;
    for (let i = 0; i < node.children.length; i += 1) {
      const child = node.children[i];
      const cost = bboxEnlargement(child.bbox, item.bbox);
      const area = bboxArea(child.bbox);
      if (cost < bestCost || (cost === bestCost && area < bestArea)) {
        bestCost = cost;
        bestArea = area;
        bestIndex = i;
      }
    }

    const sibling = insertNode(node.children[bestIndex], item);
    node.bbox = bboxFromChildren(node.children);
    if (!sibling) return null;

    node.children.push(sibling);
    node.bbox = bboxFromChildren(node.children);
    if (node.children.length <= maxEntries) return null;

    const [first, second] = quadraticSplit(node.children, makeInternal);
    Object.assign(node, first);
    return second;
  }

  const tree = {
    get size() {
      return count;
    },

    /** 批量构建（STR），会覆盖已有内容 */
    bulkLoad(list) {
      const valid = (list || []).filter((it) => it && Array.isArray(it.bbox));
      if (!valid.length) {
        root = null;
        count = 0;
        return tree;
      }
      let nodes = strPack(valid, maxEntries, makeLeaf);
      // 自底向上逐层打包，直到只剩一个根节点
      while (nodes.length > 1) {
        nodes = strPack(nodes, maxEntries, makeInternal);
      }
      root = nodes[0];
      count = valid.length;
      return tree;
    },

    /** 增量插入 */
    insert(item) {
      if (!item || !Array.isArray(item.bbox)) return tree;
      if (!root) {
        root = makeLeaf([item]);
        count = 1;
        return tree;
      }
      const sibling = insertNode(root, item);
      if (sibling) root = makeInternal([root, sibling]);
      count += 1;
      return tree;
    },

    /**
     * 包围盒范围查询
     * @returns {Array} 命中的 id 列表
     */
    search(bbox, filterFn) {
      const result = [];
      if (!root || !bbox) return result;
      const stack = [root];
      while (stack.length) {
        const node = stack.pop();
        if (!bboxIntersects(node.bbox, bbox)) continue;
        if (node.leaf) {
          for (const item of node.children) {
            if (!bboxIntersects(item.bbox, bbox)) continue;
            if (filterFn && !filterFn(item)) continue;
            result.push(item.id);
          }
        } else {
          for (const child of node.children) {
            if (bboxIntersects(child.bbox, bbox)) stack.push(child);
          }
        }
      }
      return result;
    },

    /**
     * 最邻近查询
     * @returns {Array<{ id: any, distance: number }>} 按距离升序
     */
    nearest(point, k = 1, maxDistance = Infinity) {
      const result = [];
      if (!root) return result;

      const heap = new MinHeap();
      heap.push({ node: root, dist: bboxDistance(point, root.bbox) });

      while (heap.size()) {
        const { node, dist } = heap.pop();
        // 已凑满 k 个且当前节点不可能更近，可以提前结束
        if (result.length >= k && dist > result[result.length - 1].distance) break;

        if (node.leaf) {
          for (const item of node.children) {
            const d = bboxDistance(point, item.bbox);
            if (d > maxDistance) continue;
            insertSorted(result, { id: item.id, distance: d }, k);
          }
        } else {
          for (const child of node.children) {
            const d = bboxDistance(point, child.bbox);
            if (d <= maxDistance) heap.push({ node: child, dist: d });
          }
        }
      }
      return result;
    },

    /** 按 id 删除；同 id 只删第一个命中项 */
    remove(id) {
      if (!root) return false;

      const removeFrom = (node) => {
        if (node.leaf) {
          const index = node.children.findIndex((c) => c.id === id);
          if (index === -1) return false;
          node.children.splice(index, 1);
          node.bbox = node.children.length ? bboxFromChildren(node.children) : null;
          return true;
        }
        for (const child of node.children) {
          if (!child.bbox) continue;
          if (!removeFrom(child)) continue;
          node.children = node.children.filter((c) => c.bbox !== null);
          node.bbox = node.children.length ? bboxFromChildren(node.children) : null;
          return true;
        }
        return false;
      };

      if (!removeFrom(root)) return false;
      count -= 1;

      // 根节点只剩一个子节点时降低层数，避免树越来越空
      while (root && !root.leaf && root.children.length === 1) root = root.children[0];
      if (root && root.children.length === 0) root = null;
      if (!root) count = 0;
      return true;
    },

    /** 查询某包围盒是否被完全覆盖（用于视口裁剪判断） */
    covers(bbox) {
      if (!root) return false;
      return bboxContains(root.bbox, bbox);
    },

    clear() {
      root = null;
      count = 0;
    },
  };

  if (items.length) tree.bulkLoad(items);
  return tree;
}
