// 轻量表达式求值：先解析成语法树再求值，不执行任意代码，避免注入风险
// 拆出 parse / evaluate 两段是为了让静态分析复用同一套语法，而不是另写一套正则去猜

const MAX_LENGTH = 500;

// 语法树节点类型：渲染侧按类型求值，分析侧按类型遍历
export const AST_TYPE = Object.freeze({
  LITERAL: 'Literal',
  IDENTIFIER: 'Identifier',
  MEMBER: 'Member',
  CALL: 'Call',
  UNARY: 'Unary',
  BINARY: 'Binary',
  LOGICAL: 'Logical',
});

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

// 文本化：空值统一成空串，避免出现 "undefined"
const toText = (value) => (value == null ? '' : String(value));

// 数值化：无法转换时回落 0，避免 NaN 污染后续比较
const toNumber = (value) => {
  const num = Number(value);
  return Number.isNaN(num) ? 0 : num;
};

// 白名单函数：纯数据转换，无副作用，也无法触达宿主对象
const FUNCTIONS = {
  // 长度：字符串/数组取 length，其它按字符串计数
  len: (value) => {
    if (value == null) return 0;
    return value.length != null ? value.length : toText(value).length;
  },
  upper: (value) => toText(value).toUpperCase(),
  lower: (value) => toText(value).toLowerCase(),
  number: (value) => toNumber(value),
  string: (value) => toText(value),
  // 四舍五入，第二个参数为保留小数位（限制在 0~6）
  round: (value, digits) => {
    const scale = 10 ** Math.max(0, Math.min(6, Math.trunc(toNumber(digits ?? 0))));
    return Math.round(toNumber(value) * scale) / scale;
  },
  floor: (value) => Math.floor(toNumber(value)),
  ceil: (value) => Math.ceil(toNumber(value)),
  abs: (value) => Math.abs(toNumber(value)),
  min: (...args) => (args.length ? Math.min(...args.map(toNumber)) : 0),
  max: (...args) => (args.length ? Math.max(...args.map(toNumber)) : 0),
  // 数组拼接为字符串，分隔符默认逗号
  join: (value, sep) => (Array.isArray(value) ? value.join(sep == null ? ',' : toText(sep)) : toText(value)),
};

// 构造语法节点：统一携带源文本偏移，静态检查据此定位到具体字符
function makeNode(type, start, rest) {
  return { type, start, ...rest };
}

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
      tokens.push({ type: 'number', value: Number(input.slice(start, index)), start });
      continue;
    }

    // 字符串
    if (char === '"' || char === "'") {
      const start = index;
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
      if (input[index] !== quote) throw new Error(`字符串未闭合（第 ${start + 1} 个字符）`);
      index += 1;
      tokens.push({ type: 'string', value, start });
      continue;
    }

    // 标识符
    if (/[A-Za-z_$]/.test(char)) {
      const start = index;
      while (index < input.length && /[A-Za-z0-9_$]/.test(input[index])) index += 1;
      tokens.push({ type: 'ident', value: input.slice(start, index), start });
      continue;
    }

    // 运算符
    const start = index;
    const three = input.slice(index, index + 3);
    if (three === '===' || three === '!==') {
      tokens.push({ type: 'op', value: three, start });
      index += 3;
      continue;
    }
    const two = input.slice(index, index + 2);
    if (['==', '!=', '>=', '<=', '&&', '||', '??'].includes(two)) {
      tokens.push({ type: 'op', value: two, start });
      index += 2;
      continue;
    }
    // 单字符运算符，含算术与逗号（函数参数分隔）
    if ('<>+-*/%!()[],.'.includes(char)) {
      tokens.push({ type: 'op', value: char, start });
      index += 1;
      continue;
    }

    throw new Error(`非法字符: ${char}（第 ${start + 1} 个字符）`);
  }

  return tokens;
}

// 递归下降解析：只构建语法树，不做任何求值
function parse(source) {
  const tokens = tokenize(source);
  let pos = 0;

  const peek = () => tokens[pos];
  const matchOp = (...ops) => {
    const token = peek();
    if (token && token.type === 'op' && ops.includes(token.value)) {
      pos += 1;
      return token.value;
    }
    return null;
  };
  const eat = (value) => {
    const token = peek();
    if (!token || token.value !== value) throw new Error(`期望 ${value}`);
    pos += 1;
    return token;
  };
  // 当前位置：一元运算符等需要先记起点再消费 token
  const mark = () => (peek() ? peek().start : source.length);

  function parseOr() {
    let left = parseAnd();
    let op = matchOp('||', '??');
    while (op) {
      const right = parseAnd();
      left = makeNode(AST_TYPE.LOGICAL, left.start, { operator: op, left, right });
      op = matchOp('||', '??');
    }
    return left;
  }

  function parseAnd() {
    let left = parseEquality();
    while (matchOp('&&')) {
      const right = parseEquality();
      left = makeNode(AST_TYPE.LOGICAL, left.start, { operator: '&&', left, right });
    }
    return left;
  }

  function parseEquality() {
    let left = parseRelational();
    let op = matchOp('===', '!==', '==', '!=');
    while (op) {
      const right = parseRelational();
      left = makeNode(AST_TYPE.BINARY, left.start, { operator: op, left, right });
      op = matchOp('===', '!==', '==', '!=');
    }
    return left;
  }

  function parseRelational() {
    let left = parseAdditive();
    let op = matchOp('>', '>=', '<', '<=');
    while (op) {
      const right = parseAdditive();
      left = makeNode(AST_TYPE.BINARY, left.start, { operator: op, left, right });
      op = matchOp('>', '>=', '<', '<=');
    }
    return left;
  }

  // 加减：优先级低于乘除、高于关系比较
  function parseAdditive() {
    let left = parseMultiplicative();
    let op = matchOp('+', '-');
    while (op) {
      const right = parseMultiplicative();
      left = makeNode(AST_TYPE.BINARY, left.start, { operator: op, left, right });
      op = matchOp('+', '-');
    }
    return left;
  }

  // 乘除取余
  function parseMultiplicative() {
    let left = parseUnary();
    let op = matchOp('*', '/', '%');
    while (op) {
      const right = parseUnary();
      left = makeNode(AST_TYPE.BINARY, left.start, { operator: op, left, right });
      op = matchOp('*', '/', '%');
    }
    return left;
  }

  function parseUnary() {
    // 支持一元负号与正号，例如 -count、+1
    const start = mark();
    const op = matchOp('!', '-', '+');
    if (op) {
      const argument = parseUnary();
      return makeNode(AST_TYPE.UNARY, start, { operator: op, argument });
    }
    return parsePostfix();
  }

  // 属性访问：a.b / a[0]，不支持下钻函数
  function parsePostfix() {
    let node = parsePrimary();
    for (;;) {
      if (matchOp('.')) {
        const token = peek();
        if (!token || token.type !== 'ident') throw new Error('属性名不合法');
        pos += 1;
        if (FORBIDDEN.has(token.value)) throw new Error(`禁止访问属性: ${token.value}`);
        node = makeNode(AST_TYPE.MEMBER, node.start, {
          object: node,
          property: makeNode(AST_TYPE.LITERAL, token.start, { value: token.value }),
          computed: false,
        });
        continue;
      }
      if (matchOp('[')) {
        const property = parseOr();
        eat(']');
        node = makeNode(AST_TYPE.MEMBER, node.start, { object: node, property, computed: true });
        continue;
      }
      break;
    }
    return node;
  }

  function parsePrimary() {
    const token = peek();
    if (!token) throw new Error('表达式不完整');

    if (token.type === 'number' || token.type === 'string') {
      pos += 1;
      return makeNode(AST_TYPE.LITERAL, token.start, { value: token.value });
    }

    if (token.type === 'ident') {
      pos += 1;
      if (FORBIDDEN.has(token.value)) throw new Error(`禁止使用的标识符: ${token.value}`);
      // 字面量直接收敛成 Literal，避免分析时被当成变量引用
      if (token.value === 'true') return makeNode(AST_TYPE.LITERAL, token.start, { value: true });
      if (token.value === 'false') return makeNode(AST_TYPE.LITERAL, token.start, { value: false });
      if (token.value === 'null') return makeNode(AST_TYPE.LITERAL, token.start, { value: null });
      if (token.value === 'undefined') {
        return makeNode(AST_TYPE.LITERAL, token.start, { value: undefined });
      }
      // 函数调用：仅允许白名单内的内置函数，其余一律拒绝
      const next = peek();
      if (next && next.type === 'op' && next.value === '(') {
        if (!FUNCTIONS[token.value]) throw new Error(`不支持的函数: ${token.value}`);
        pos += 1;
        const args = [];
        const close = peek();
        if (!(close && close.type === 'op' && close.value === ')')) {
          args.push(parseOr());
          while (matchOp(',')) args.push(parseOr());
        }
        eat(')');
        return makeNode(AST_TYPE.CALL, token.start, { name: token.value, args });
      }
      return makeNode(AST_TYPE.IDENTIFIER, token.start, { name: token.value });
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
 * 对语法树求值
 * 作用域只读，可调用的函数限定在白名单内
 */
export function evaluateAst(ast, scope = {}) {
  if (!ast) return undefined;

  switch (ast.type) {
    case AST_TYPE.LITERAL:
      return ast.value;

    case AST_TYPE.IDENTIFIER:
      return scope == null ? undefined : scope[ast.name];

    case AST_TYPE.MEMBER: {
      const object = evaluateAst(ast.object, scope);
      const key = ast.computed ? evaluateAst(ast.property, scope) : ast.property.value;
      return object == null ? undefined : object[key];
    }

    case AST_TYPE.CALL: {
      const fn = FUNCTIONS[ast.name];
      if (!fn) throw new Error(`不支持的函数: ${ast.name}`);
      return fn(...ast.args.map((arg) => evaluateAst(arg, scope)));
    }

    case AST_TYPE.UNARY: {
      const value = evaluateAst(ast.argument, scope);
      if (ast.operator === '!') return !value;
      return ast.operator === '-' ? -value : +value;
    }

    case AST_TYPE.BINARY: {
      const left = evaluateAst(ast.left, scope);
      const right = evaluateAst(ast.right, scope);
      switch (ast.operator) {
        case '+': return left + right;
        case '-': return left - right;
        case '*': return left * right;
        case '/': return left / right;
        case '%': return left % right;
        case '>': return left > right;
        case '>=': return left >= right;
        case '<': return left < right;
        case '<=': return left <= right;
        case '===': return left === right;
        case '!==': return left !== right;
        case '==': return left == right;
        case '!=': return left != right;
        default: throw new Error(`未知运算符: ${ast.operator}`);
      }
    }

    case AST_TYPE.LOGICAL: {
      // 逻辑运算按需求值右侧，与 JavaScript 的短路语义一致
      const left = evaluateAst(ast.left, scope);
      if (ast.operator === '&&') return left && evaluateAst(ast.right, scope);
      if (ast.operator === '||') return left || evaluateAst(ast.right, scope);
      return left ?? evaluateAst(ast.right, scope);
    }

    default:
      throw new Error(`未知的语法节点: ${ast.type}`);
  }
}

/**
 * 解析表达式为语法树
 * 静态分析直接复用这里，保证"检查的语法"与"运行的语法"完全同源
 */
export function parseExpression(source) {
  // 保留原文不裁剪，节点位置才是相对用户输入的偏移；空白由 tokenize 跳过
  const text = source == null ? '' : String(source);
  if (!text.trim()) throw new Error('表达式为空');
  if (text.length > MAX_LENGTH) throw new Error('表达式过长');
  return parse(text);
}

/**
 * 求值入口
 * 非法表达式会抛错，由调用方决定降级方式
 */
export function evaluate(expression, scope = {}) {
  if (typeof expression !== 'string') return expression;
  if (!expression.trim()) return undefined;
  if (expression.length > MAX_LENGTH) throw new Error('表达式过长');
  return evaluateAst(parseCached(expression), scope);
}

// AST 缓存：同一表达式在一轮渲染里会被反复求值（插值、条件、循环逐份），
// 缓存语法树可省掉重复的 tokenize + parse；语法树只读，跨作用域复用是安全的
const AST_CACHE_LIMIT = 500;
const astCache = new Map();

function parseCached(source) {
  const hit = astCache.get(source);
  if (hit) return hit;
  const ast = parse(source);
  // 简单封顶：写满就整体清空，避免长尾表达式把内存越撑越大
  if (astCache.size >= AST_CACHE_LIMIT) astCache.clear();
  astCache.set(source, ast);
  return ast;
}

const SINGLE_TEMPLATE = /^\s*\{\{([\s\S]+?)\}\}\s*$/;
const TEMPLATE = /\{\{\s*([\s\S]+?)\s*\}\}/g;

// 模板编译缓存：把"静态文本 + 表达式 AST"的分段结果按源串缓存。
// 模板插值是渲染期最频繁的一步，缓存后每次重渲染只做 AST 求值，
// 不再重复做正则扫描与表达式解析。
const TEMPLATE_CACHE_LIMIT = 500;
const templateCache = new Map();

// 单个表达式片段：解析成功存 AST，失败只留标记，求值时按原语义降级
function compilePart(source) {
  try {
    return { ast: parseExpression(source) };
  } catch {
    return { failed: true };
  }
}

function compileTemplate(source) {
  const single = source.match(SINGLE_TEMPLATE);
  // 只有"整串就是一个表达式"才保留原始类型；
  // 多个 {{ }} 混排时首尾花括号也会被上面的正则匹配到，必须再确认内部没有嵌套
  if (single && !single[1].includes('{{') && !single[1].includes('}}')) {
    return { single: true, ...compilePart(single[1]) };
  }
  // 多段混排：拆成"文本 / 表达式"交替的序列；全局正则每次用新的，避免 lastIndex 串场
  const pattern = new RegExp(TEMPLATE.source, 'g');
  const parts = [];
  let cursor = 0;
  let match = pattern.exec(source);
  while (match) {
    if (match.index > cursor) parts.push({ text: source.slice(cursor, match.index) });
    parts.push(compilePart(match[1]));
    cursor = match.index + match[0].length;
    match = pattern.exec(source);
  }
  if (cursor < source.length) parts.push({ text: source.slice(cursor) });
  return { single: false, parts };
}

function getCompiled(source) {
  const hit = templateCache.get(source);
  if (hit) return hit;
  const compiled = compileTemplate(source);
  // 与 AST 缓存同样的封顶策略：写满整体清空
  if (templateCache.size >= TEMPLATE_CACHE_LIMIT) templateCache.clear();
  templateCache.set(source, compiled);
  return compiled;
}

/**
 * 模板取值
 * 整体就是 {{ 表达式 }} 时保留原始类型（数字/布尔/对象），否则做字符串插值
 */
export function resolveTemplate(value, scope = {}) {
  if (typeof value !== 'string') return value;
  const compiled = getCompiled(value);
  if (compiled.single) {
    if (compiled.failed) return value;
    try {
      return evaluateAst(compiled.ast, scope);
    } catch {
      return value;
    }
  }
  let output = '';
  for (const part of compiled.parts) {
    // 静态片段直接拼接
    if (part.text != null) {
      output += part.text;
      continue;
    }
    if (part.failed) continue;
    try {
      const result = evaluateAst(part.ast, scope);
      output += result == null ? '' : String(result);
    } catch {
      // 单段求值失败只丢这一段，不影响其它文本
    }
  }
  return output;
}
