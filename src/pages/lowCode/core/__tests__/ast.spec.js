// 语法树回归：结构、位置信息，以及与 evaluate 行为的一致性
import { describe, expect, it } from 'vitest';
import { AST_TYPE, evaluate, evaluateAst, parseExpression } from '../expression';

const scope = {
  data: { title: '你好', items: [{ id: 1 }, { id: 2 }], cb: null },
  count: 3,
  flag: true,
};

describe('parseExpression 语法树结构', () => {
  it('字面量不会被当成变量引用', () => {
    expect(parseExpression('42')).toMatchObject({ type: AST_TYPE.LITERAL, value: 42 });
    expect(parseExpression('true')).toMatchObject({ type: AST_TYPE.LITERAL, value: true });
    expect(parseExpression('null')).toMatchObject({ type: AST_TYPE.LITERAL, value: null });
  });

  it('标识符与成员访问', () => {
    const ast = parseExpression('data.title');
    expect(ast.type).toBe(AST_TYPE.MEMBER);
    expect(ast.computed).toBe(false);
    expect(ast.object).toMatchObject({ type: AST_TYPE.IDENTIFIER, name: 'data' });
    expect(ast.property).toMatchObject({ type: AST_TYPE.LITERAL, value: 'title' });
  });

  it('数组下标标记为计算属性', () => {
    const ast = parseExpression('data.items[1].id');
    expect(ast.type).toBe(AST_TYPE.MEMBER);
    expect(ast.computed).toBe(false);
    expect(ast.property.value).toBe('id');
    expect(ast.object.computed).toBe(true);
    expect(ast.object.property).toMatchObject({ type: AST_TYPE.LITERAL, value: 1 });
  });

  it('函数调用保留函数名与实参', () => {
    const ast = parseExpression('max(count * 2, len(data.title))');
    expect(ast.type).toBe(AST_TYPE.CALL);
    expect(ast.name).toBe('max');
    expect(ast.args).toHaveLength(2);
    expect(ast.args[0].type).toBe(AST_TYPE.BINARY);
    expect(ast.args[1]).toMatchObject({ type: AST_TYPE.CALL, name: 'len' });
  });

  it('逻辑与算术运算按优先级分层', () => {
    const ast = parseExpression('count + 1 === 4 && flag');
    expect(ast.type).toBe(AST_TYPE.LOGICAL);
    expect(ast.operator).toBe('&&');
    expect(ast.left.type).toBe(AST_TYPE.BINARY);
    expect(ast.left.operator).toBe('===');
    expect(ast.left.left.operator).toBe('+');
  });
});

describe('parseExpression 位置信息', () => {
  it('记录节点在源文本中的起点', () => {
    // 前导空格应被跳过，位置指向真实起始字符
    const ast = parseExpression('  data.title');
    expect(ast.start).toBe(2);
    expect(ast.object.start).toBe(2);
  });

  it('计算属性内部表达式也有位置', () => {
    const ast = parseExpression('items[count]');
    expect(ast.property.start).toBe(6);
  });
});

describe('parseExpression 错误报告', () => {
  it('非法字符带位置提示', () => {
    expect(() => parseExpression('1 @ 2')).toThrow('第 3 个字符');
  });

  it('字符串未闭合', () => {
    expect(() => parseExpression("'abc")).toThrow('字符串未闭合');
  });

  it('空表达式直接拒绝', () => {
    expect(() => parseExpression('   ')).toThrow('表达式为空');
  });
});

describe('evaluateAst 与 evaluate 一致', () => {
  const cases = [
    '42',
    "'abc'",
    'data.title',
    'data.items[1].id',
    'count > 2',
    'count >= 3 && flag',
    'count < 2 || flag',
    '!flag',
    '(count > 1) === true',
    'missing ?? 5',
    '1 + 2 * 3',
    '(1 + 2) * 3',
    '10 - 4 / 2',
    'count % 2',
    '-count',
    '+count + 1',
    '-(1 + 2)',
    "'a' + count",
    'max(count * 2, len(data.title))',
    "upper(string(round(1.26, 1)))",
    'data.cb ?? 7',
  ];

  it.each(cases)('%s 两条路径结果相同', (src) => {
    expect(evaluateAst(parseExpression(src), scope)).toEqual(evaluate(src, scope));
  });
});

describe('evaluateAst 短路与安全', () => {
  it('逻辑运算按需求值右侧', () => {
    // 左侧已能决定结果时，右侧的非法下钻不应影响结果
    expect(evaluateAst(parseExpression('false && data.a.b.c'), scope)).toBe(false);
    expect(evaluateAst(parseExpression('true || data.a.b.c'), scope)).toBe(true);
    expect(evaluateAst(parseExpression('count ?? data.a.b.c'), scope)).toBe(3);
  });

  it('危险标识符在解析阶段即被拒绝', () => {
    expect(() => parseExpression('window')).toThrow('禁止使用的标识符');
    expect(() => parseExpression('data.__proto__')).toThrow('禁止访问属性');
  });
});
