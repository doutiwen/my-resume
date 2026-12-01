import { describe, it, expect } from 'vitest';
import { formatArea, formatLength, measureGeometry } from '../measureMath.js';

const LINE = { type: 'LineString', coordinates: [[0, 0], [1, 0]] };
const SQUARE = {
  type: 'Polygon',
  coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]],
};

describe('Y 组：测量计算与格式化', () => {
  it('Y1 短长度用米', () => {
    expect(formatLength(523.45)).toBe('523.5 米');
  });

  it('Y2 长长度用公里', () => {
    expect(formatLength(111195.08)).toBe('111.20 公里');
  });

  it('Y3 小面积用平方米', () => {
    expect(formatArea(5234)).toBe('5234 平方米');
  });

  it('Y4 大面积用平方公里', () => {
    expect(formatArea(2.5e6)).toBe('2.50 平方公里');
  });

  it('Y5 测距走测地算法', () => {
    const result = measureGeometry('distance', LINE);
    expect(result.type).toBe('distance');
    expect(result.length).toBeCloseTo(111195.08, 0);
    expect(result.text).toBe('111.20 公里');
  });

  it('Y6 测面同时给出面积与周长', () => {
    const result = measureGeometry('area', SQUARE);
    expect(result.type).toBe('area');
    expect(result.area).toBeGreaterThan(1e10);
    expect(result.perimeter).toBeGreaterThan(4e5);
    expect(result.text).toContain('平方公里');
    expect(result.detail).toContain('周长');
  });

  it('Y7 非法输入返回占位符', () => {
    expect(formatLength(NaN)).toBe('—');
    expect(formatArea(undefined)).toBe('—');
  });
});
