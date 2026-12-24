// 表达式求值安全性与正确性回归
import { describe, expect, it } from 'vitest';
import { evaluate, resolveTemplate } from '../expression';

const scope = {
  data: { title: '你好', items: [{ id: 1 }, { id: 2 }] },
  names: ['a', 'b'],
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

describe('evaluate 算术运算', () => {
  it('四则与取余', () => {
    expect(evaluate('1 + 2 * 3')).toBe(7);
    expect(evaluate('(1 + 2) * 3')).toBe(9);
    expect(evaluate('10 - 4 / 2')).toBe(8);
    expect(evaluate('count % 2', scope)).toBe(1);
  });

  it('一元正负号', () => {
    expect(evaluate('-count', scope)).toBe(-3);
    expect(evaluate('+count + 1', scope)).toBe(4);
    expect(evaluate('-(1 + 2)')).toBe(-3);
  });

  it('算术与比较混用', () => {
    expect(evaluate('count * 2 > 5', scope)).toBe(true);
    expect(evaluate('count + 1 === 4', scope)).toBe(true);
  });

  it('加号同时承担字符串拼接', () => {
    expect(evaluate("'a' + count", scope)).toBe('a3');
    expect(evaluate("data.title + '！'", scope)).toBe('你好！');
  });
});

describe('evaluate 白名单函数', () => {
  it('字符串与长度', () => {
    expect(evaluate('len(data.title)', scope)).toBe(2);
    expect(evaluate('len(data.items)', scope)).toBe(2);
    expect(evaluate("upper('ab')")).toBe('AB');
    expect(evaluate("lower('AB')")).toBe('ab');
    expect(evaluate("string(12)")).toBe('12');
    expect(evaluate('len(missing)', scope)).toBe(0);
  });

  it('数值处理', () => {
    expect(evaluate("number('12')")).toBe(12);
    expect(evaluate("number('abc')")).toBe(0);
    expect(evaluate('round(1.234, 2)')).toBe(1.23);
    expect(evaluate('round(1.5)')).toBe(2);
    expect(evaluate('floor(1.9)')).toBe(1);
    expect(evaluate('ceil(1.1)')).toBe(2);
    expect(evaluate('-abs(0 - 3)')).toBe(-3);
  });

  it('多参数与数组', () => {
    expect(evaluate('min(3, 1, 2)')).toBe(1);
    expect(evaluate('max(3, 1, 2)')).toBe(3);
    expect(evaluate('min()')).toBe(0);
    expect(evaluate("join(names, '-')", scope)).toBe('a-b');
    expect(evaluate('join(names)', scope)).toBe('a,b');
    expect(evaluate("join('ab', '-')")).toBe('ab');
  });

  it('支持嵌套调用与表达式实参', () => {
    expect(evaluate('max(count * 2, len(data.title))', scope)).toBe(6);
    expect(evaluate("upper(string(round(1.26, 1)))")).toBe('1.3');
    expect(evaluate("len(join('abc', ','))")).toBe(3);
  });
});

describe('resolveTemplate 模板插值', () => {
  // 循环体里的典型写法：一段文本里放多个局部变量
  const local = { row: { name: '订单 A', amount: 1280 }, index: 0 };

  it('整串只有一个表达式时保留原始类型', () => {
    expect(resolveTemplate('{{ row.amount }}', local)).toBe(1280);
    expect(resolveTemplate(' {{ data.items }} ', scope)).toEqual(scope.data.items);
  });

  it('多个 {{ }} 混排时逐个插值', () => {
    expect(resolveTemplate('{{ row.name }} · 金额 {{ row.amount }}', local)).toBe(
      '订单 A · 金额 1280',
    );
    expect(resolveTemplate('{{ row.name }}({{ index }})', local)).toBe('订单 A(0)');
  });

  it('单个片段报错时只丢该片段，不影响其它文本', () => {
    expect(resolveTemplate('前缀 {{ state. }} 后缀', {})).toBe('前缀  后缀');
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

// 求值走了语法树缓存：同一表达式重复求值，结果必须与作用域严格对应
describe('evaluate 语法树缓存', () => {
  it('同一表达式在不同作用域下各自求值', () => {
    const expression = 'count * 2';
    expect(evaluate(expression, { count: 2 })).toBe(4);
    expect(evaluate(expression, { count: 5 })).toBe(10);
  });

  it('非法表达式每次都按失败处理，不会被缓存成结果', () => {
    const expression = 'state.';
    expect(() => evaluate(expression)).toThrow();
    expect(() => evaluate(expression)).toThrow();
    // 与合法表达式混跑时互不干扰
    expect(evaluate('state.value', { state: { value: 1 } })).toBe(1);
  });
});

// 模板走了编译缓存：分段结果按源串复用，命中后结果仍必须与作用域一致
describe('resolveTemplate 编译缓存', () => {
  it('同一模板在不同作用域下各自求值', () => {
    const template = '{{ a }} + {{ b }}';
    expect(resolveTemplate(template, { a: 1, b: 2 })).toBe('1 + 2');
    expect(resolveTemplate(template, { a: 'x', b: 'y' })).toBe('x + y');
  });

  it('空值渲染成空串，静态文本与 0 原样保留', () => {
    const template = '前缀 {{ missing }} 后缀';
    expect(resolveTemplate(template, {})).toBe('前缀  后缀');
    expect(resolveTemplate(template, { missing: null })).toBe('前缀  后缀');
    expect(resolveTemplate('{{ n }} 件', { n: 0 })).toBe('0 件');
  });

  it('单段模板继续保留原始类型', () => {
    expect(resolveTemplate('{{ items }}', { items: [1, 2] })).toEqual([1, 2]);
    expect(resolveTemplate('{{ flag }}', { flag: false })).toBe(false);
  });
});
