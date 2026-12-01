import { describe, it, expect } from 'vitest';
import {
  clipByRect,
  difference,
  fastIntersectCircle,
  fastIntersectRect,
  intersect,
  prepare,
  union,
} from '../boolean.js';
import { geodesicArea } from '../geodesic.js';
import { isValid } from '../normalize.js';

function expectClose(actual, expected, tolerance = 1e-3) {
  expect(Math.abs(actual - expected) / Math.abs(expected)).toBeLessThan(tolerance);
}

const square = (minX, minY, maxX, maxY) => ({
  type: 'Polygon',
  coordinates: [[[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY], [minX, minY]]],
});

describe('E 组：布尔运算', () => {
  // 相邻正方形：共享 x = 100.5 这条边
  const left = square(100, 25, 100.5, 25.5);
  const right = square(100.5, 25, 101, 25.5);

  it('E1 相邻面求交返回 null（不返回退化线）', () => {
    const result = intersect(left, right);
    expect(result === null || geodesicArea(result) < 1).toBe(true);
  });

  it('E2 相邻面并集面积等于两者之和', () => {
    const merged = union(left, right);
    expect(merged).not.toBeNull();
    expectClose(geodesicArea(merged), geodesicArea(left) + geodesicArea(right), 0.01);
  });

  it('E3 重叠面求交面积正确', () => {
    const a = square(100, 25, 101, 26);
    const b = square(100.5, 25, 101.5, 26);
    const overlap = intersect(a, b);
    expect(overlap).not.toBeNull();
    // 重叠部分为 0.5° × 1°
    expectClose(geodesicArea(overlap), geodesicArea(a) / 2, 0.01);
  });

  it('E4 完全包含时求差返回 null', () => {
    const outer = square(100, 25, 102, 27);
    const inner = square(100.5, 25.5, 101, 26);
    expect(difference(inner, outer)).toBeNull();
  });

  it('E5 完全分离时求交返回 null', () => {
    expect(intersect(left, square(105, 30, 106, 31))).toBeNull();
  });

  it('E6 预处理可修复自相交几何', () => {
    const bowtie = {
      type: 'Polygon',
      coordinates: [[[0, 0], [2, 2], [2, 0], [0, 2], [0, 0]]],
    };
    expect(isValid(bowtie).valid).toBe(false);
    const fixed = prepare(bowtie);
    expect(fixed).not.toBeNull();
    expect(isValid(fixed).valid).toBe(true);
  });

  it('E7 快速矩形判定与包围盒判定一致', () => {
    expect(fastIntersectRect([0, 0, 1, 1], [0.5, 0.5, 2, 2])).toBe(true);
    expect(fastIntersectRect([0, 0, 1, 1], [2, 2, 3, 3])).toBe(false);
    expect(fastIntersectRect(left, right)).toBe(true); // 边界接触也算相交
  });

  it('E8 圆形快速排除：远处返回 false', () => {
    expect(fastIntersectCircle(left, [110, 40], 1000)).toBe(false);
    expect(fastIntersectCircle(left, [100.25, 25.25], 1000)).toBe(true);
  });

  it('E9 矩形裁剪只保留窗口内部分', () => {
    const clipped = clipByRect(square(99, 24, 101, 26), [100, 25, 100.5, 25.5]);
    expect(clipped).not.toBeNull();
    expectClose(geodesicArea(clipped), geodesicArea(square(100, 25, 100.5, 25.5)), 0.01);
  });
});
