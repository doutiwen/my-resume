import { describe, it, expect } from 'vitest';
import {
  ARC_MAX_HEIGHT,
  ARC_MIN_HEIGHT,
  ARC_SEGMENTS,
  MAX_COLUMN_HEIGHT,
  buildFlowArcPoints,
  columnHeightForArea,
} from '../globeMath.js';

describe('Z 组：地球展示量算', () => {
  it('Z1 柱体高度按面积平方根缩放，非法面积返回 0', () => {
    expect(columnHeightForArea(0, 100)).toBe(0);
    expect(columnHeightForArea(-1, 100)).toBe(0);
    expect(columnHeightForArea(10, 0)).toBe(0);
    expect(columnHeightForArea(100, 100)).toBe(MAX_COLUMN_HEIGHT);
    expect(columnHeightForArea(25, 100)).toBe(MAX_COLUMN_HEIGHT / 2);
    // 超过最大值时封顶，不会冲出上限
    expect(columnHeightForArea(200, 100)).toBe(MAX_COLUMN_HEIGHT);
  });

  it('Z2 弧线两端落在城市上、弧顶在中间且高低受限', () => {
    const from = [116.407, 39.904];
    const to = [113.264, 23.129];
    const points = buildFlowArcPoints(from, to);

    expect(points).toHaveLength(ARC_SEGMENTS + 1);
    expect(points[0]).toEqual([from[0], from[1], 0]);
    expect(points[points.length - 1][0]).toBeCloseTo(to[0], 10);
    expect(points[points.length - 1][1]).toBeCloseTo(to[1], 10);
    expect(points[points.length - 1][2]).toBeCloseTo(0, 10);

    const apex = points[ARC_SEGMENTS / 2];
    expect(apex[0]).toBeCloseTo((from[0] + to[0]) / 2, 10);
    expect(apex[1]).toBeCloseTo((from[1] + to[1]) / 2, 10);
    expect(apex[2]).toBeGreaterThan(ARC_MIN_HEIGHT);
    expect(apex[2]).toBeLessThanOrEqual(ARC_MAX_HEIGHT);
  });

  it('Z3 极短与极长距离的弧顶高度都被钳制在上下限', () => {
    const tiny = buildFlowArcPoints([100, 25], [100.001, 25.001], { segments: 4 });
    expect(tiny[2][2]).toBeCloseTo(ARC_MIN_HEIGHT, 6);

    const long = buildFlowArcPoints([80, 20], [130, 50], { segments: 4 });
    expect(long[2][2]).toBeCloseTo(ARC_MAX_HEIGHT, 6);
  });
});
