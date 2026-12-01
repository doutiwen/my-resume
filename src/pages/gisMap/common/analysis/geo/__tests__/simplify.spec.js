import { describe, it, expect } from 'vitest';
import {
  removeSmallParts,
  simplifyGeometry,
  simplifyRing,
  simplifyTopology,
  visvalingam,
} from '../simplify.js';
import { geodesicArea } from '../geodesic.js';

function expectClose(actual, expected, tolerance = 0.01) {
  expect(Math.abs(actual - expected) / Math.abs(expected)).toBeLessThan(tolerance);
}

/** 从环中截取 [start, end] 之间的顶点序列 */
function extractChain(ring, start, end) {
  const i = ring.findIndex((p) => p[0] === start[0] && p[1] === start[1]);
  const j = ring.findIndex((p) => p[0] === end[0] && p[1] === end[1]);
  return ring.slice(i, j + 1);
}

// 两个多边形共享同一条带曲折的边界链
const POLY_A = {
  type: 'Polygon',
  coordinates: [[
    [100, 25], [101, 25], [101.2, 25.05], [101.4, 25.02], [101.6, 25.08],
    [101.8, 25.03], [102, 25], [102, 25.5], [100, 25.5], [100, 25],
  ]],
};
const POLY_B = {
  type: 'Polygon',
  coordinates: [[
    [101, 25], [101.2, 25.05], [101.4, 25.02], [101.6, 25.08],
    [101.8, 25.03], [102, 25], [102, 25.5], [101, 25.5], [101, 25],
  ]],
};

describe('G 组：简化与拓扑保持', () => {
  it('G1 折线简化会去掉近共线点', () => {
    const line = { type: 'LineString', coordinates: [[0, 0], [1, 0.001], [2, 0]] };
    const simplified = simplifyGeometry(line, 0.01);
    expect(simplified.coordinates.length).toBe(2);
  });

  it('G1b 容差更小时保留中间点', () => {
    const line = { type: 'LineString', coordinates: [[0, 0], [1, 0.001], [2, 0]] };
    expect(simplifyGeometry(line, 0.0001).coordinates.length).toBe(3);
  });

  it('G2 闭合环简化后至少保留 4 个点（含闭合点）', () => {
    const ring = POLY_A.coordinates[0];
    expect(simplifyRing(ring, 0.05).length).toBeGreaterThanOrEqual(4);
  });

  it('G3 共享边在不同面中保持完全一致（拓扑保持）', () => {
    const [simplifiedA, simplifiedB] = simplifyTopology([POLY_A, POLY_B], 0.05);
    const chainA = extractChain(simplifiedA.coordinates[0], [101, 25], [102, 25.5]);
    const chainB = extractChain(simplifiedB.coordinates[0], [101, 25], [102, 25.5]);
    expect(chainA.length).toBeGreaterThan(1);
    expect(chainA).toEqual(chainB);
  });

  it('G3b 简化确实去掉了部分顶点', () => {
    const [simplifiedA] = simplifyTopology([POLY_A, POLY_B], 0.05);
    expect(simplifiedA.coordinates[0].length).toBeLessThan(POLY_A.coordinates[0].length);
  });

  it('G4 简化后面积变化可控', () => {
    const [simplifiedA] = simplifyTopology([POLY_A, POLY_B], 0.05);
    expectClose(geodesicArea(simplifiedA), geodesicArea(POLY_A), 0.05);
  });

  it('G5 小部件不会被静默丢弃，而是出现在 dropped 清单里', () => {
    const tiny = {
      type: 'Polygon',
      coordinates: [[[100, 25], [100.001, 25], [100.001, 25.001], [100, 25.001], [100, 25]]],
    };
    const big = {
      type: 'Polygon',
      coordinates: [[[101, 26], [102, 26], [102, 27], [101, 27], [101, 26]]],
    };
    const multi = { type: 'MultiPolygon', coordinates: [big.coordinates, tiny.coordinates] };
    const { geometry, dropped } = removeSmallParts(multi, 1e8);
    expect(dropped.length).toBe(1);
    expect(geometry.coordinates.length).toBe(1);
    expect(dropped[0].area).toBeGreaterThan(0);
  });

  it('G6 阈值以下返回 null 并记录被丢弃项', () => {
    const tiny = {
      type: 'Polygon',
      coordinates: [[[100, 25], [100.001, 25], [100.001, 25.001], [100, 25.001], [100, 25]]],
    };
    const result = removeSmallParts(tiny, 1e8);
    expect(result.geometry).toBeNull();
    expect(result.dropped.length).toBe(1);
  });

  it('G7 Visvalingam 按比例抽稀且保持闭合', () => {
    const ring = POLY_A.coordinates[0];
    const simplified = visvalingam(ring, 0.6);
    expect(simplified.length).toBeLessThan(ring.length);
    expect(simplified[0]).toEqual(simplified[simplified.length - 1]);
  });
});
