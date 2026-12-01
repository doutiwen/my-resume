import { describe, it, expect } from 'vitest';
import {
  bboxIntersects,
  contains,
  distance,
  intersects,
  pointInPolygon,
  touches,
  within,
} from '../relation.js';

const square = (minX, minY, maxX, maxY) => ({
  type: 'Polygon',
  coordinates: [[[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY], [minX, minY]]],
});

describe('F 组：空间关系', () => {
  const a = square(100, 25, 101, 26);

  it('F1 点与多边形三态：内部 / 外部 / 边界', () => {
    expect(pointInPolygon([100.5, 25.5], a)).toBe(true);
    expect(pointInPolygon([99, 24], a)).toBe(false);
    expect(pointInPolygon([100, 25], a)).toBe('boundary');
    expect(pointInPolygon([100.5, 25], a)).toBe('boundary');
  });

  it('F2 共享边的两个面：相交成立、相切成立、不构成包含', () => {
    const left = square(100, 25, 100.5, 25.5);
    const right = square(100.5, 25, 101, 25.5);
    expect(intersects(left, right)).toBe(true);
    expect(touches(left, right)).toBe(true);
    expect(contains(left, right)).toBe(false);
  });

  it('F3 完全包含时 contains 成立、touches 不成立', () => {
    const outer = square(100, 25, 102, 27);
    const inner = square(100.5, 25.5, 101, 26);
    expect(contains(outer, inner)).toBe(true);
    expect(touches(outer, inner)).toBe(false);
    expect(within(inner, outer)).toBe(true);
  });

  it('F4 容差敏感性：微小间隙在宽松容差下判为相切', () => {
    const gap = 1e-9;
    const neighbor = square(101 + gap, 25, 102, 26);
    expect(intersects(a, neighbor, 1e-7)).toBe(true);
    expect(intersects(a, neighbor, 1e-12)).toBe(false);
  });

  it('F5 面到面最小距离（相隔 1 度纬度）', () => {
    const lower = square(100, 25, 100.5, 25.5);
    const upper = square(100, 26.5, 100.5, 27);
    expect(Math.abs(distance(lower, upper) - 111195.08) / 111195.08).toBeLessThan(0.001);
  });

  it('F5b 相交几何距离为 0', () => {
    expect(distance(a, square(100.2, 25.2, 101.2, 26.2))).toBe(0);
  });

  it('F6 点恰好落在环顶点上判为边界', () => {
    expect(pointInPolygon([101, 26], a)).toBe('boundary');
  });

  it('F7 包围盒相交判定', () => {
    expect(bboxIntersects([0, 0, 1, 1], [0.5, 0.5, 2, 2])).toBe(true);
    expect(bboxIntersects([0, 0, 1, 1], [1.5, 1.5, 2, 2])).toBe(false);
  });

  it('F8 分离几何不相交也不相切', () => {
    const far = square(105, 30, 106, 31);
    expect(intersects(a, far)).toBe(false);
    expect(touches(a, far)).toBe(false);
    expect(contains(a, far)).toBe(false);
  });
});
