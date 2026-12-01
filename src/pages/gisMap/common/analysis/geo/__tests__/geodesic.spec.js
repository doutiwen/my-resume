import { describe, it, expect } from 'vitest';
import {
  compareMetrics,
  geodesicArea,
  geodesicBuffer,
  geodesicLength,
  planarArea,
  greatCircleDistance,
} from '../geodesic.js';
import { isValid } from '../normalize.js';
import { metersPerDegreeLat, metersPerDegreeLon } from '../spatialReference.js';

function expectClose(actual, expected, tolerance = 1e-4) {
  expect(Math.abs(actual - expected) / Math.abs(expected)).toBeLessThan(tolerance);
}

/** 1° × 1° 参考矩形（100~101°E, 25~26°N） */
const RECT = {
  type: 'Polygon',
  coordinates: [[[100, 25], [101, 25], [101, 26], [100, 26], [100, 25]]],
};
const RECT_AREA = 1.1159734986e10; // km² ≈ 11159.7

describe('C 组：长度与面积', () => {
  it('C1 空几何返回 0 且不抛异常', () => {
    expect(geodesicArea(null)).toBe(0);
    expect(geodesicLength(null)).toBe(0);
  });

  it('C2 1°×1° 矩形面积约 11159.7 km²', () => {
    expectClose(geodesicArea(RECT), RECT_AREA, 1e-3);
  });

  it('C2b 面积与经纬向尺度乘积一致', () => {
    const expected = metersPerDegreeLon(25.5) * metersPerDegreeLat();
    expectClose(geodesicArea(RECT), expected, 1e-3);
  });

  it('C3 环方向不影响面积，结果恒为非负', () => {
    const reversed = {
      type: 'Polygon',
      coordinates: [RECT.coordinates[0].slice().reverse()],
    };
    expectClose(geodesicArea(reversed), geodesicArea(RECT), 1e-9);
    expect(geodesicArea(reversed)).toBeGreaterThan(0);
  });

  it('C4 带洞多边形扣减洞面积', () => {
    const hole = {
      type: 'Polygon',
      coordinates: [[[100.25, 25.25], [100.75, 25.25], [100.75, 25.75], [100.25, 25.75], [100.25, 25.25]]],
    };
    const withHole = {
      type: 'Polygon',
      coordinates: [RECT.coordinates[0], hole.coordinates[0]],
    };
    expectClose(geodesicArea(withHole), geodesicArea(RECT) - geodesicArea(hole), 1e-3);
  });

  it('C5 MultiPolygon 面积为各部件之和', () => {
    const far = {
      type: 'Polygon',
      coordinates: [[[105, 30], [106, 30], [106, 31], [105, 31], [105, 30]]],
    };
    const multi = { type: 'MultiPolygon', coordinates: [RECT.coordinates, far.coordinates] };
    expectClose(geodesicArea(multi), geodesicArea(RECT) + geodesicArea(far), 1e-9);
  });

  it('C6 跨 180° 经线不出现负面积，且与同形状等价', () => {
    const crossing = {
      type: 'Polygon',
      coordinates: [[[179, 10], [-179, 10], [-179, 20], [179, 20], [179, 10]]],
    };
    const shifted = {
      type: 'Polygon',
      coordinates: [[[0, 10], [2, 10], [2, 20], [0, 20], [0, 10]]],
    };
    const area = geodesicArea(crossing);
    expect(area).toBeGreaterThan(0);
    expectClose(area, geodesicArea(shifted), 0.01);
  });

  it('C7 跨纬度较大时平面法与测地法产生显著偏差', () => {
    const tall = {
      type: 'Polygon',
      coordinates: [[[0, 0], [1, 0], [1, 60], [0, 60], [0, 0]]],
    };
    const metrics = compareMetrics(tall);
    expect(Math.abs(metrics.area.deltaRatio)).toBeGreaterThan(0.03);
  });

  it('C7b 小范围下两种算法差异很小（说明选型合理）', () => {
    const metrics = compareMetrics(RECT);
    expect(Math.abs(metrics.area.deltaRatio)).toBeLessThan(0.01);
  });

  it('C8 折线长度为分段之和', () => {
    const line = { type: 'LineString', coordinates: [[100, 25], [100.5, 25], [100.5, 25.5]] };
    const expected =
      greatCircleDistance([100, 25], [100.5, 25]) + greatCircleDistance([100.5, 25], [100.5, 25.5]);
    expectClose(geodesicLength(line), expected, 1e-12);
  });

  it('C9 平面值按度计量，与测地值单位不同', () => {
    expect(planarArea(RECT)).toBeCloseTo(1, 6); // 度²
    expect(geodesicArea(RECT)).toBeGreaterThan(1e10); // 平方米
  });
});

describe('D 组：测地缓冲', () => {
  it('D1 赤道点缓冲 1km，周长接近 2πr', () => {
    const buffered = geodesicBuffer({ type: 'Point', coordinates: [0, 0] }, 1000);
    expectClose(geodesicLength(buffered), 2 * Math.PI * 1000, 0.005);
  });

  it('D1b 赤道点缓冲 1km，面积接近 πr²', () => {
    const buffered = geodesicBuffer({ type: 'Point', coordinates: [0, 0] }, 1000);
    expectClose(geodesicArea(buffered), Math.PI * 1000 * 1000, 0.005);
  });

  it('D2 纬度 60° 处缓冲呈各向异性：经向跨度约为纬向 2 倍', () => {
    const buffered = geodesicBuffer({ type: 'Point', coordinates: [100, 60] }, 1000);
    const ring = buffered.coordinates[0];
    const lons = ring.map((p) => p[0]);
    const lats = ring.map((p) => p[1]);
    const lonSpan = Math.max(...lons) - Math.min(...lons);
    const latSpan = Math.max(...lats) - Math.min(...lats);
    expect(lonSpan / latSpan).toBeCloseTo(2, 1);
  });

  it('D3 缓冲后面积单调增大', () => {
    expect(geodesicArea(geodesicBuffer(RECT, 500))).toBeGreaterThan(geodesicArea(RECT));
  });

  it('D4 距离为 0 时几何不变', () => {
    const buffered = geodesicBuffer(RECT, 0);
    expectClose(geodesicArea(buffered), geodesicArea(RECT), 1e-9);
  });

  it('D5 面缓冲的增量符合周长×距离的预期', () => {
    const buffered = geodesicBuffer(RECT, 500);
    const increase = geodesicArea(buffered) - geodesicArea(RECT);
    // 理论增量 ≈ 周长 × 0.5km + π × 0.5km²（圆角补偿）
    const expected = geodesicLength(RECT) * 500 + Math.PI * 500 * 500;
    expectClose(increase, expected, 0.05);
  });

  it('D6 缓冲结果仍是合法几何', () => {
    expect(isValid(geodesicBuffer(RECT, 500)).valid).toBe(true);
    expect(isValid(geodesicBuffer({ type: 'Point', coordinates: [100, 25] }, 800)).valid).toBe(true);
  });
});
