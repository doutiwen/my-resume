import { describe, it, expect } from 'vitest';
import {
  degreeToMeters,
  metersPerDegreeLat,
  metersPerDegreeLon,
  metersToDegree,
  createLocalProjection,
  transform,
} from '../spatialReference.js';
import { geodesicLength } from '../geodesic.js';

/** 相对误差断言 */
function expectClose(actual, expected, tolerance = 1e-4) {
  expect(Math.abs(actual - expected) / Math.abs(expected)).toBeLessThan(tolerance);
}

describe('A 组：坐标系与单位换算', () => {
  it('A1 赤道 1 度经度 ≈ 111195.08 m', () => {
    const line = { type: 'LineString', coordinates: [[0, 0], [1, 0]] };
    expectClose(geodesicLength(line), 111195.08, 1e-6);
  });

  it('A2 1 度纬度在球面下为常数', () => {
    const line = { type: 'LineString', coordinates: [[100, 25], [100, 26]] };
    expectClose(geodesicLength(line), 111195.08, 1e-6);
  });

  it('A3 纬度 25.5° 处 1 度经度 ≈ 100363.04 m', () => {
    expectClose(metersPerDegreeLon(25.5), 100363.04, 1e-5);
  });

  it('A4 纬度 60° 处 1 度经度恰为赤道的一半', () => {
    expectClose(metersPerDegreeLon(60) * 2, metersPerDegreeLon(0), 1e-9);
    expectClose(metersPerDegreeLon(60), 55597.54, 1e-5);
  });

  it('A5 米与度换算可逆', () => {
    const degrees = metersToDegree(1000, 60, 'lon');
    expectClose(degreeToMeters(degrees, 60, 'lon'), 1000, 1e-9);
  });

  it('A5b 纬向尺度与纬度无关', () => {
    expectClose(metersPerDegreeLat(0), metersPerDegreeLat(60), 1e-12);
  });

  it('A6 局部等距投影可逆', () => {
    const geometry = {
      type: 'Polygon',
      coordinates: [[[100, 25], [101, 25], [101, 26], [100, 26], [100, 25]]],
    };
    const { project, unproject, center } = createLocalProjection(geometry);
    for (const p of geometry.coordinates[0]) {
      const roundTrip = unproject(project(p));
      expect(Math.abs(roundTrip[0] - p[0])).toBeLessThan(1e-9);
      expect(Math.abs(roundTrip[1] - p[1])).toBeLessThan(1e-9);
    }
    // 投影中心应落在包围盒中心
    expectClose(center[0], 100.5, 1e-9);
    expectClose(center[1], 25.5, 1e-9);
  });

  it('A7 4490 与 4326 之间为基准差异，坐标数值不变', () => {
    const geometry = { type: 'Point', coordinates: [102.71, 25.04] };
    expect(transform(geometry, 4490, 4326)).toEqual(geometry);
    expect(transform(geometry, 4326, 4490)).toEqual(geometry);
  });
});
