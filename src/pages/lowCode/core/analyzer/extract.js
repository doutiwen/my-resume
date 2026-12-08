// 表达式抽取：把模板文本拆成 {{ }} 片段解析成语法树，再抽取作用域根引用
import { AST_TYPE, parseExpression } from '../expression';

// 与 resolveTemplate 使用同一套匹配规则，保证"分析到的"与"运行时解析的"一致
const TEMPLATE_SOURCE = '\\{\\{([\\s\\S]+?)\\}\\}';

// 只有这三个根会被当作数据引用，其余标识符一律视为可疑的裸变量
const SCOPE_ROOTS = {
  state: 'state',
  sources: 'source',
  event: 'event',
};

// 把成员链拆成"根标识符 + 逐级属性"，计算属性无法静态确定时标记 dynamic
function flattenMember(ast) {
  const segments = [];
  let current = ast;

  while (current && current.type === AST_TYPE.MEMBER) {
    let key = null;
    if (!current.computed) {
      key = current.property.value;
    } else if (current.property.type === AST_TYPE.LITERAL) {
      key = String(current.property.value);
    }
    segments.unshift({ key, dynamic: key == null });
    current = current.object;
  }

  if (!current || current.type !== AST_TYPE.IDENTIFIER) return null;
  return { root: current.name, start: current.start, segments };
}

/**
 * 从语法树里收集作用域根引用
 * 返回 [{ scope, key, start }]，scope 为 bare 时表示没有命名空间的裸标识符
 */
export function collectRefsFromAst(ast, out = []) {
  if (!ast) return out;

  switch (ast.type) {
    case AST_TYPE.LITERAL:
      return out;

    case AST_TYPE.IDENTIFIER: {
      // 只写作用域根（如 {{ state }}）表示引用整张表；其余裸标识符运行时取不到值
      const prefix = SCOPE_ROOTS[ast.name];
      out.push(
        prefix
          ? { scope: prefix, key: '*', start: ast.start }
          : { scope: 'bare', key: ast.name, start: ast.start },
      );
      return out;
    }

    case AST_TYPE.MEMBER: {
      const chain = flattenMember(ast);
      if (!chain) {
        collectRefsFromAst(ast.object, out);
      } else {
        const prefix = SCOPE_ROOTS[chain.root];
        const first = chain.segments[0];
        if (prefix) {
          out.push({
            scope: prefix,
            // 动态下标无法静态确定具体字段，用 * 表示"整张表"
            key: first && !first.dynamic ? String(first.key) : '*',
            start: chain.start,
          });
        } else {
          out.push({ scope: 'bare', key: chain.root, start: chain.start });
        }
      }
      // 计算属性里的表达式本身也可能是引用，例如 state[index]
      if (ast.computed) collectRefsFromAst(ast.property, out);
      return out;
    }

    case AST_TYPE.CALL:
      ast.args.forEach((arg) => collectRefsFromAst(arg, out));
      return out;

    case AST_TYPE.UNARY:
      collectRefsFromAst(ast.argument, out);
      return out;

    case AST_TYPE.BINARY:
    case AST_TYPE.LOGICAL:
      collectRefsFromAst(ast.left, out);
      collectRefsFromAst(ast.right, out);
      return out;

    default:
      return out;
  }
}

/**
 * 从一段文本里提取全部 {{ }} 表达式
 * 解析失败不抛错，把错误留在结果里，交给静态检查统一上报
 */
export function extractExpressions(text) {
  const source = String(text ?? '');
  const items = [];
  // 每次新建正则，避免全局匹配的 lastIndex 在多次调用之间串状态
  const pattern = new RegExp(TEMPLATE_SOURCE, 'g');

  let match = pattern.exec(source);
  while (match) {
    const body = match[1].trim();
    const start = match.index + match[0].indexOf(body);
    const item = { text: body, start, end: start + body.length, ast: null, error: null };

    try {
      item.ast = parseExpression(body);
    } catch (error) {
      item.error = error.message;
    }

    items.push(item);
    match = pattern.exec(source);
  }

  return items;
}
