import { describe, it, expect } from 'vitest';
import { createGridIndex } from '../gridIndex.js';
import { bboxIntersects } from '../bbox.js';

function bruteForce(items, bbox) {
  return items
    .filter((item) => bboxIntersects(item.bbox, bbox))
    .map((item) => item.id)
    .sort((a, b) => a - b);
}

const asc = (list) => list.slice().sort((a, b) => a - b);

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

describe('J 组：格网索引', () => {
  const items = buildGridItems(10);

  it('J1 批量构建后 size 正确且类型为 grid', () => {
    const index = createGridIndex(items);
    expect(index.size).toBe(100);
    expect(index.kind).toBe('grid');
  });

  it('J2 范围查询结果与暴力筛选一致', () => {
    const index = createGridIndex(items);
    const queries = [
      [0, 0, 5, 5],
      [3, 3, 9, 9],
      [0, 0, 100, 100],
      [1, 1, 1, 1],
    ];
    for (const query of queries) {
      expect(asc(index.search(query))).toEqual(bruteForce(items, query));
    }
  });

  it('J3 空索引查询返回空数组', () => {
    const index = createGridIndex();
    expect(index.search([0, 0, 10, 10])).toEqual([]);
    expect(index.nearest([0, 0])).toEqual([]);
    expect(index.size).toBe(0);
  });

  it('J4 插入范围外的条目会触发重建，查询不漏', () => {
    const index = createGridIndex([
      { id: 1, bbox: [0, 0, 1, 1] },
      { id: 2, bbox: [1, 1, 2, 2] },
    ]);
    index.insert({ id: 3, bbox: [100, 100, 101, 101] });
    expect(index.size).toBe(3);
    expect(asc(index.search([100, 100, 100.5, 100.5]))).toEqual([3]);
    expect(asc(index.search([0, 0, 2, 2]))).toEqual([1, 2]);
  });

  it('J5 删除后不再被命中', () => {
    const index = createGridIndex(items);
    expect(index.remove(0)).toBe(true);
    expect(index.search([0, 0, 1, 1])).toEqual([]);
    expect(index.remove(999)).toBe(false);
  });

  it('J6 最邻近查询按距离升序', () => {
    const index = createGridIndex([
      { id: 'a', bbox: [0, 0, 0, 0] },
      { id: 'b', bbox: [3, 0, 3, 0] },
      { id: 'c', bbox: [10, 0, 10, 0] },
    ]);
    const nearest = index.nearest([1, 0], 2);
    expect(nearest.map((n) => n.id)).toEqual(['a', 'b']);
  });

  it('J7 最邻近查询支持最大距离限制', () => {
    const index = createGridIndex([
      { id: 1, bbox: [0, 0, 0, 0] },
      { id: 2, bbox: [100, 100, 100, 100] },
    ]);
    expect(index.nearest([0, 0], 5, 10).map((n) => n.id)).toEqual([1]);
  });

  it('J8 跨格子的面要素仍能被正确命中', () => {
    const index = createGridIndex([
      { id: 'big', bbox: [0, 0, 19, 19] },
      { id: 'small', bbox: [8, 8, 9, 9] },
    ]);
    expect(asc(index.search([1, 1, 2, 2]))).toEqual(['big']);
    expect(asc(index.search([8.5, 8.5, 8.6, 8.6]))).toEqual(['big', 'small']);
  });

  it('J9 单点数据集不会因退化范围而出错', () => {
    const index = createGridIndex([{ id: 1, bbox: [100, 25, 100, 25] }]);
    expect(index.search([99, 24, 101, 26])).toEqual([1]);
    expect(index.nearest([100, 25], 1)[0].id).toBe(1);
  });
});
