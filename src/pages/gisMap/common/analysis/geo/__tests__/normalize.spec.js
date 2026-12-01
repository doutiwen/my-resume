import { describe, it, expect } from 'vitest';
import {
  bboxOf,
  isValid,
  normalize,
  signedArea,
  snap,
} from '../normalize.js';

describe('B 组：归一化与合法性', () => {
  it('B1 未闭合环会被补上闭合点', () => {
    const g = normalize({
      type: 'Polygon',
      coordinates: [[[0, 0], [1, 0], [1, 1], [0, 1]]],
    });
    const ring = g.coordinates[0];
    expect(ring[0]).toEqual(ring[ring.length - 1]);
    expect(ring.length).toBe(5);
  });

  it('B2 相邻重复点会被去掉', () => {
    const g = normalize({
      type: 'Polygon',
      coordinates: [[[0, 0], [0, 0], [1, 0], [1, 1], [0, 1], [0, 0]]],
    });
    expect(g.coordinates[0].length).toBe(5);
  });

  it('B3 环方向会被统一为外环逆时针', () => {
    // 顺时针录入的矩形
    const clockwise = {
      type: 'Polygon',
      coordinates: [[[0, 0], [0, 1], [1, 1], [1, 0], [0, 0]]],
    };
    expect(signedArea(clockwise.coordinates[0])).toBeLessThan(0);
    const g = normalize(clockwise);
    expect(signedArea(g.coordinates[0])).toBeGreaterThan(0);
  });

  it('B4 自相交的 8 字形多边形被判为无效', () => {
    const bowtie = {
      type: 'Polygon',
      coordinates: [[[0, 0], [2, 2], [2, 0], [0, 2], [0, 0]]],
    };
    const result = isValid(bowtie);
    expect(result.valid).toBe(false);
    expect(typeof result.reason).toBe('string');
  });

  it('B5 共线退化环被丢弃', () => {
    const collinear = {
      type: 'Polygon',
      coordinates: [[[0, 0], [1, 0], [2, 0], [0, 0]]],
    };
    expect(normalize(collinear)).toBeNull();
  });

  it('B6 退化洞会被过滤，外环保留', () => {
    const g = normalize({
      type: 'Polygon',
      coordinates: [
        [[0, 0], [4, 0], [4, 4], [0, 4], [0, 0]],
        [[1, 1], [2, 1], [3, 1], [1, 1]], // 共线退化洞
      ],
    });
    expect(g.coordinates.length).toBe(1);
  });

  it('B7 吸附可消除浮点抖动', () => {
    const geometry = {
      type: 'LineString',
      coordinates: [[100.0000000000001, 25], [100.0000000000002, 25.5]],
    };
    const snapped = snap(geometry, 1e-9);
    expect(snapped.coordinates[0][0]).toBe(snapped.coordinates[1][0]);
  });

  it('B8 包围盒计算正确', () => {
    const bbox = bboxOf({
      type: 'Polygon',
      coordinates: [[[100, 25], [101, 25], [101, 26], [100, 26], [100, 25]]],
    });
    expect(bbox).toEqual([100, 25, 101, 26]);
  });

  it('B9 合法矩形通过校验', () => {
    expect(
      isValid({
        type: 'Polygon',
        coordinates: [[[100, 25], [101, 25], [101, 26], [100, 26], [100, 25]]],
      })
    ).toEqual({ valid: true });
  });
});
