import { describe, it, expect } from 'vitest';
import { dmsToDecimal, formatDms, parseDms, toDms } from '../dms.js';

describe('X 组：角度解析与格式化', () => {
  it('X1 十进制度直接解析', () => {
    expect(parseDms('100.26648')).toBeCloseTo(100.26648, 9);
    expect(parseDms(25.609593)).toBeCloseTo(25.609593, 9);
  });

  it('X2 度分秒字符串解析', () => {
    expect(parseDms(`100°15'59.33"`)).toBeCloseTo(100.26648, 4);
    expect(parseDms(`25°36'34.5"`)).toBeCloseTo(25.60958, 4);
  });

  it('X3 空格分隔也能解析', () => {
    expect(parseDms('100 15 59.33')).toBeCloseTo(100.26648, 4);
  });

  it('X4 负号作用在整体上', () => {
    expect(parseDms(`-100°15'`)).toBeCloseTo(-100.25, 9);
  });

  it('X5 非法输入返回 NaN', () => {
    expect(Number.isNaN(parseDms('abcd'))).toBe(true);
    expect(Number.isNaN(parseDms(''))).toBe(true);
    expect(Number.isNaN(parseDms(null))).toBe(true);
    expect(Number.isNaN(parseDms(undefined))).toBe(true);
  });

  it('X6 十进制度转度分秒', () => {
    expect(toDms(100.26648)).toEqual({ degree: 100, minute: 15, second: 59.33 });
    expect(toDms(-100.25)).toEqual({ degree: -100, minute: 15, second: 0 });
  });

  it('X7 度分秒转十进制度', () => {
    expect(dmsToDecimal({ degree: 100, minute: 15, second: 59.33 })).toBeCloseTo(100.26648, 4);
    expect(dmsToDecimal({ degree: -100, minute: 15, second: 0 })).toBeCloseTo(-100.25, 9);
  });

  it('X8 十进制 → 度分秒 → 十进制可往返', () => {
    const origin = 100.26648;
    expect(dmsToDecimal(toDms(origin))).toBeCloseTo(origin, 5);
  });

  it('X9 格式化输出带单位符号', () => {
    expect(formatDms(100.26648)).toBe(`100°15'59.33"`);
  });

  it('X10 非法输入的分支兜底', () => {
    expect(toDms('abc')).toEqual({ degree: 0, minute: 0, second: 0 });
    expect(dmsToDecimal()).toBe(0);
  });
});
