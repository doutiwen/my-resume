// 轻量表达式求值：只支持取值、比较与逻辑运算，不执行函数调用，避免注入风险
const MAX_LENGTH = 500;

// 禁止访问的标识符，防止通过表达式枚举宿主对象
const FORBIDDEN = new Set([
  'window',
  'document',
  'globalThis',
  'this',
  'self',
  'parent',
  'top',
  'eval',
  'Function',
  'constructor',
  '__proto__',
  'prototype',
]);

function tokenize(input) {
  const tokens = [];
  let index = 0;

  while (index < input.length) {
    const char = input[index];

    if (/\s/.test(char)) {
      index += 1;
      continue;
    }

    // 数字
    if (/[0-9]/.test(char) || (char === '.' && /[0-9]/.test(input[index + 1] || ''))) {
      const start = index;
      while (index < input.length && /[0-9.]/.test(input[index])) index += 1;
      tokens.push({ type: 'number', value: Number(input.slice(start, index)) });
      continue;
    }

    // 字符串
    if (char === '"' || char === "'") {
      const quote = char;
      index += 1;
      let value = '';
      while (index < input.length && input[index] !== quote) {
        if (input[index] === '\\') {
          value += input[index + 1] ?? '';
          index += 2;
          continue;
        }
        value += input[index];
        index += 1;
      }
      if (input[index] !== quote) throw new Error('字符串未闭合');
      index += 1;
      tokens.push({ type: 'string', value });
      continue;
    }

    // 标识符
    if (/[A-Za-z_$]/.test(char)) {
      const start = index;
      while (index < input.length && /[A-Za-z0-9_$]/.test(input[index])) index += 1;
      tokens.push({ type: 'ident', value: input.slice(start, index) });
      continue;
    }

    // 运算符
    const three = input.slice(index, index + 3);
    if (three === '===' || three === '!==') {
      tokens.push({ type: 'op', value: three });
      index += 3;
      continue;
    }
    const two = input.slice(index, index + 2);
    if (['==', '!=', '>=', '<=', '&&', '||', '??'].includes(two)) {
      tokens.push({ type: 'op', value: two });
      index += 2;
      continue;
    }
    if ('<>+-!()[],.'.includes(char)) {
      tokens.push({ type: 'op', value: char });
      index += 1;
      continue;
    }

    throw new Error(`非法字符: ${char}`);
  }

  return tokens;
}

// 递归下降解析并直接求值
function parse(tokens, scope) {
  let pos = 0;
  const peek = () => tokens[pos];
  const eat = (value) => {
    const token = peek();
    if (!token || token.value !== value) throw new Error(`期望 ${value}`);
    pos += 1;
    return token;
  };
  const matchOp = (...ops) => {
    const token = peek();
    if (token && token.type === 'op' && ops.includes(token.value)) {
      pos += 1;
      return token.value;
    }
    return null;
  };

  function parseOr() {
    let left = parseAnd();
    let op = matchOp('||', '??');
    while (op) {
      const right = parseAnd();
      left = op === '||' ? left || right : left ?? right;
      op = matchOp('||', '??');
    }
    return left;
  }

  function parseAnd() {
    let left = parseEquality();
    while (matchOp('&&')) {
      const right = parseEquality();
      left = left && right;
    }
    return left;
  }

  function parseEquality() {
    let left = parseRelational();
    let op = matchOp('===', '!==', '==', '!=');
    while (op) {
      const right = parseRelational();
      if (op === '===') left = left === right;
      else if (op === '!==') left = left !== right;
      else if (op === '==') left = left == right;
      else left = left != right;
      op = matchOp('===', '!==', '==', '!=');
    }
    return left;
  }

  function parseRelational() {
    let left = parseUnary();
    let op = matchOp('>', '>=', '<', '<=');
    while (op) {
      const right = parseUnary();
      if (op === '>') left = left > right;
      else if (op === '>=') left = left >= right;
      else if (op === '<') left = left < right;
      else left = left <= right;
      op = matchOp('>', '>=', '<', '<=');
    }
    return left;
  }

  function parseUnary() {
    const op = matchOp('!', '-');
    if (op) {
      const value = parseUnary();
      return op === '!' ? !value : -value;
    }
    return parsePostfix();
  }

  // 属性访问：a.b / a[0]，不支持下钻函数
  function parsePostfix() {
    let value = parsePrimary();
    for (;;) {
      if (matchOp('.')) {
        const token = peek();
        if (!token || token.type !== 'ident') throw new Error('属性名不合法');
        pos += 1;
        if (FORBIDDEN.has(token.value)) throw new Error(`禁止访问属性: ${token.value}`);
        value = value == null ? undefined : value[token.value];
        continue;
      }
      if (matchOp('[')) {
        const key = parseOr();
        eat(']');
        value = value == null ? undefined : value[key];
        continue;
      }
      break;
    }
    return value;
  }

  function parsePrimary() {
    const token = peek();
    if (!token) throw new Error('表达式不完整');

    if (token.type === 'number' || token.type === 'string') {
      pos += 1;
      return token.value;
    }

    if (token.type === 'ident') {
      pos += 1;
      if (FORBIDDEN.has(token.value)) throw new Error(`禁止使用的标识符: ${token.value}`);
      if (token.value === 'true') return true;
      if (token.value === 'false') return false;
      if (token.value === 'null') return null;
      if (token.value === 'undefined') return undefined;
      return scope == null ? undefined : scope[token.value];
    }

    if (token.type === 'op' && token.value === '(') {
      pos += 1;
      const value = parseOr();
      eat(')');
      return value;
    }

    throw new Error(`无法解析: ${token.value}`);
  }

  const result = parseOr();
  if (pos !== tokens.length) throw new Error('表达式存在多余内容');
  return result;
}

/**
 * 求值入口
 * 非法表达式会抛错，由调用方决定降级方式
 */
export function evaluate(expression, scope = {}) {
  if (typeof expression !== 'string') return expression;
  const text = expression.trim();
  if (!text) return undefined;
  if (text.length > MAX_LENGTH) throw new Error('表达式过长');
  return parse(tokenize(text), scope);
}

const SINGLE_TEMPLATE = /^\s*\{\{([\s\S]+?)\}\}\s*$/;
const TEMPLATE = /\{\{\s*([\s\S]+?)\s*\}\}/g;

/**
 * 模板取值
 * 整体就是 {{ 表达式 }} 时保留原始类型（数字/布尔/对象），否则做字符串插值
 */
export function resolveTemplate(value, scope = {}) {
  if (typeof value !== 'string') return value;
  const single = value.match(SINGLE_TEMPLATE);
  if (single) {
    try {
      return evaluate(single[1], scope);
    } catch {
      return value;
    }
  }
  return value.replace(TEMPLATE, (_, expression) => {
    try {
      const result = evaluate(expression, scope);
      return result == null ? '' : String(result);
    } catch {
      return '';
    }
  });
}
