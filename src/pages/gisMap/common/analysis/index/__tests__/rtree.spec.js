import { describe, it, expect } from 'vitest';
import { createRTree } from '../rtree.js';
import { bboxIntersects } from '../bbox.js';

/** 暴力筛选，作为索引结果的参照 */
function bruteForce(items, bbox) {
  return items
    .filter((item) => bboxIntersects(item.bbox, bbox))
    .map((item) => item.id)
    .sort((a, b) => a - b);
}

const asc = (list) => list.slice().sort((a, b) => a - b);

/** 构建规则网格上的方块条目 */
function buildGridItems(size) {
  const items = [];
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      const x = col * 2;
      const y = row * 2;
      items.push({ id: row * size + col, bbox: [x, y, x + 1, y + 1] });
    }
  }
  return items;
}

describe('I 组：R-tree', () => {
  const items = buildGridItems(10); // 100 个条目

  it('I1 批量构建后 size 正确', () => {
    const tree = createRTree(items);
    expect(tree.size).toBe(100);
  });

  it('I2 范围查询结果与暴力筛选一致', () => {
    const tree = createRTree(items);
    const queries = [
      [0, 0, 5, 5],
      [3, 3, 9, 9],
      [0, 0, 100, 100],
      [50, 50, 60, 60],
      [1, 1, 1, 1],
    ];
    for (const query of queries) {
      expect(asc(tree.search(query))).toEqual(bruteForce(items, query));
    }
  });

  it('I3 空树查询返回空数组', () => {
    const tree = createRTree();
    expect(tree.search([0, 0, 10, 10])).toEqual([]);
    expect(tree.nearest([0, 0])).toEqual([]);
    expect(tree.size).toBe(0);
  });

  it('I4 增量插入后查询仍然正确', () => {
    const tree = createRTree(items.slice(0, 20));
    for (const item of items.slice(20)) tree.insert(item);
    expect(tree.size).toBe(100);
    expect(asc(tree.search([0, 0, 5, 5]))).toEqual(bruteForce(items, [0, 0, 5, 5]));
  });

  it('I5 大量插入会触发分裂，查询结果依然正确', () => {
    const many = buildGridItems(20); // 400 个，必然触发多轮分裂
    const tree = createRTree();
    for (const item of many) tree.insert(item);
    expect(tree.size).toBe(400);
    expect(asc(tree.search([10, 10, 20, 20]))).toEqual(bruteForce(many, [10, 10, 20, 20]));
  });

  it('I6 删除后不再被查询命中', () => {
    const tree = createRTree(items);
    expect(tree.remove(0)).toBe(true);
    expect(tree.size).toBe(99);
    expect(tree.search([0, 0, 1, 1])).toEqual([]);
    // 再次删除同一个 id 应返回 false
    expect(tree.remove(0)).toBe(false);
  });

  it('I7 最邻近查询按距离升序', () => {
    const points = [
      { id: 'a', bbox: [0, 0, 0, 0] },
      { id: 'b', bbox: [3, 0, 3, 0] },
      { id: 'c', bbox: [10, 0, 10, 0] },
    ];
    const tree = createRTree(points);
    const nearest = tree.nearest([1, 0], 2);
    expect(nearest.map((n) => n.id)).toEqual(['a', 'b']);
    expect(nearest[0].distance).toBeLessThan(nearest[1].distance);
  });

  it('I8 最邻近查询支持最大距离限制', () => {
    const tree = createRTree([
      { id: 1, bbox: [0, 0, 0, 0] },
      { id: 2, bbox: [100, 100, 100, 100] },
    ]);
    expect(tree.nearest([0, 0], 5, 10).map((n) => n.id)).toEqual([1]);
  });

  it('I9 重叠包围盒全部返回', () => {
    const overlapping = [
      { id: 1, bbox: [0, 0, 10, 10] },
      { id: 2, bbox: [5, 5, 15, 15] },
      { id: 3, bbox: [6, 6, 7, 7] },
    ];
    const tree = createRTree(overlapping);
    expect(asc(tree.search([6, 6, 6.5, 6.5]))).toEqual([1, 2, 3]);
  });

  it('I10 covers 判断整体包含关系', () => {
    const tree = createRTree(items);
    expect(tree.covers([0, 0, 19, 19])).toBe(true);
    expect(tree.covers([0, 0, 100, 100])).toBe(false);
  });

  it('I11 search 支持自定义过滤函数', () => {
    const tree = createRTree(items);
    const hit = tree.search([0, 0, 100, 100], (item) => item.id < 5);
    expect(hit.length).toBe(5);
  });
});
