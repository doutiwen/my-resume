// 表达式求值安全性与正确性回归
import { describe, expect, it } from 'vitest';
import { evaluate } from '../expression';

const scope = {
  data: { title: '你好', items: [{ id: 1 }, { id: 2 }] },
  count: 3,
  flag: true,
};

describe('evaluate 基础能力', () => {
  it('数字、字符串、布尔与空值', () => {
    expect(evaluate('42')).toBe(42);
    expect(evaluate("'abc'")).toBe('abc');
    expect(evaluate('true')).toBe(true);
    expect(evaluate('null')).toBeNull();
  });

  it('路径与数组下标', () => {
    expect(evaluate('data.title', scope)).toBe('你好');
    expect(evaluate('data.items[1].id', scope)).toBe(2);
  });

  it('比较与逻辑', () => {
    expect(evaluate('count > 2', scope)).toBe(true);
    expect(evaluate('count >= 3 && flag', scope)).toBe(true);
    expect(evaluate('count < 2 || flag', scope)).toBe(true);
    expect(evaluate('!flag', scope)).toBe(false);
  });

  it('括号与空值合并', () => {
    expect(evaluate('(count > 1) === true', scope)).toBe(true);
    expect(evaluate('missing ?? 5', scope)).toBe(5);
  });

  it('字符串值参与比较', () => {
    expect(evaluate("data.title === '你好'", scope)).toBe(true);
  });
});

describe('evaluate 安全限制', () => {
  it('拒绝函数调用', () => {
    expect(() => evaluate('alert(1)', scope)).toThrow();
    expect(() => evaluate("data.title.toString()", scope)).toThrow();
  });

  it('拒绝危险标识符与属性', () => {
    expect(() => evaluate('window', scope)).toThrow();
    expect(() => evaluate('document.cookie', scope)).toThrow();
    expect(() => evaluate('data.__proto__', scope)).toThrow();
  });

  it('拒绝多余内容与超长表达式', () => {
    expect(() => evaluate('1 2')).toThrow();
    expect(() => evaluate('a'.repeat(600))).toThrow();
  });
});
