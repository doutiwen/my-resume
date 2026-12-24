// 数据源向导：粘贴一段示例响应就能拿到可引用的字段路径，不用手写表达式
// 纯函数，编辑器控件与测试共用，不依赖 Vue
import { getByPath } from './context';

// 推断上限：层级再深、字段再多对配置没有帮助，只会把面板撑长
const MAX_DEPTH = 5;
const MAX_FIELDS = 60;
const PREVIEW_LENGTH = 40;

/**
 * 解析示例响应文本
 * 空文本表示"还没填"，不算错误；非法 JSON 返回可展示的提示
 */
export function parseSample(text) {
  const raw = String(text ?? '').trim();
  if (!raw) return { ok: true, value: null, error: '' };
  try {
    return { ok: true, value: JSON.parse(raw), error: '' };
  } catch (error) {
    return { ok: false, value: null, error: `JSON 格式错误：${error.message}` };
  }
}

function typeOf(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

function previewOf(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return `Array(${value.length})`;
  if (typeof value === 'object') return `Object(${Object.keys(value).length})`;
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text.length > PREVIEW_LENGTH ? `${text.slice(0, PREVIEW_LENGTH)}…` : text;
}

// 数组只看首个元素：示例响应的每一项结构一致，展开全部只会产生重复字段
function childEntries(value) {
  if (Array.isArray(value)) return value.length ? [[0, value[0]]] : [];
  if (value && typeof value === 'object') return Object.entries(value);
  return [];
}

function joinPath(base, key, isArray) {
  if (isArray) return `${base}[${key}]`;
  return base ? `${base}.${key}` : String(key);
}

/**
 * 把示例响应拍平成字段清单
 * 返回 [{ path: 'data.list[0].id', label: 'data.list[].id', type, preview }]
 * path 可直接拼进 {{ sources.名称 + path }}，label 用于面板展示
 */
export function flattenFields(sample, options = {}) {
  const maxDepth = options.maxDepth ?? MAX_DEPTH;
  const limit = options.limit ?? MAX_FIELDS;
  const fields = [];
  if (sample == null || typeof sample !== 'object') return fields;

  const visit = (value, path, depth) => {
    if (fields.length >= limit) return;
    const children = childEntries(value);
    // 叶子、空对象、空数组与到达深度上限的分支都作为可引用字段
    if (!children.length || depth >= maxDepth) {
      fields.push({
        path,
        label: path ? path.replace(/\[\d+\]/g, '[]') : '（根节点）',
        type: typeOf(value),
        preview: previewOf(value),
      });
      return;
    }
    children.forEach(([key, child]) => {
      visit(child, joinPath(path, key, Array.isArray(value)), depth + 1);
    });
  };

  visit(sample, '', 0);
  return fields;
}

/**
 * 拼接字段引用
 * 没有数据源名称时不给出引用，避免生成 {{ sources..xxx }} 这种坏表达式
 */
export function fieldRef(sourceName, path) {
  const name = String(sourceName ?? '').trim();
  if (!name) return '';
  const rest = String(path ?? '').trim();
  if (!rest) return `{{ sources.${name} }}`;
  return `{{ sources.${name}${rest.startsWith('[') ? '' : '.'}${rest} }}`;
}

/**
 * 取值路径：把整包响应裁剪到真正关心的子树
 * 空路径原样返回，便于"先接上接口再决定取哪一段"
 */
export function pickData(data, path) {
  const raw = String(path ?? '').trim();
  if (!raw) return data;
  return getByPath(data, raw);
}

/**
 * 把字段引用写进文本
 * 光标有效时插在光标处（有选区就替换选区），否则追加到末尾；
 * 返回 { text, caret }，caret 用于连续插入时继续往后写
 */
export function insertFieldRef(text, ref, cursor) {
  const base = String(text ?? '');
  const token = String(ref ?? '');
  if (!token) return { text: base, caret: base.length };

  const start = Number.isInteger(cursor?.start) ? cursor.start : -1;
  const end = Number.isInteger(cursor?.end) ? cursor.end : start;
  // 光标越界（换过节点、文本被改短）按追加处理，保证引用不会落在文本外
  if (start < 0 || start > base.length) {
    return { text: base + token, caret: base.length + token.length };
  }

  const safeEnd = Math.max(start, Math.min(end, base.length));
  return {
    text: base.slice(0, start) + token + base.slice(safeEnd),
    caret: start + token.length,
  };
}

/**
 * 键值对 ↔ 对象：查询参数与请求头在面板里按行编辑
 * 行式结构便于增删与保持输入顺序，空键的行不写进文档
 */
export function toKeyValueRows(source) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) return [];
  return Object.entries(source).map(([key, value]) => ({
    key,
    value: value == null ? '' : String(value),
  }));
}

export function fromKeyValueRows(rows) {
  const out = {};
  (Array.isArray(rows) ? rows : []).forEach((row) => {
    const key = String(row?.key ?? '').trim();
    if (!key) return;
    out[key] = String(row?.value ?? '');
  });
  return out;
}

// 请求头只保留有名字的项，值统一成字符串
export function normalizeHeaders(headers) {
  return fromKeyValueRows(toKeyValueRows(headers));
}

// 行样本：数组取首条；接口常见的 { list: [...] } 包装取唯一的数组字段
function rowSample(source) {
  if (Array.isArray(source)) return source[0] ?? null;
  if (!source || typeof source !== 'object') return null;
  const arrays = Object.values(source).filter(Array.isArray);
  if (arrays.length === 1) return arrays[0][0] ?? null;
  return source;
}

// 列名取字段路径最后一段，去掉数组下标
function columnTitle(path) {
  const text = String(path || '').replace(/\[\d+\]/g, '');
  const last = text.split('.').filter(Boolean).pop();
  return last || text || '列';
}

/**
 * 从数据源示例推断表格列
 * 只保留叶子字段（对象/数组作为列没有意义），最多 limit 列
 * 返回 [{ key, title }]，key 支持 a.b 与 [0] 下标，表格用 getByPath 取值
 */
export function inferColumns(source, options = {}) {
  const limit = options.limit ?? 8;
  const sample = rowSample(source);
  if (!sample || typeof sample !== 'object') return [];

  const seen = new Set();
  const columns = [];
  for (const field of flattenFields(sample, { maxDepth: 3, limit: limit * 5 })) {
    if (field.type === 'object' || field.type === 'array') continue;
    // 数组元素（tags[0] 这类）不适合直接当列，跳过
    if (!field.path || field.path.includes('[') || seen.has(field.path)) continue;
    seen.add(field.path);
    columns.push({ key: field.path, title: columnTitle(field.path) });
    if (columns.length >= limit) break;
  }
  return columns;
}

/**
 * 收集文档里已命名的数据源（按名称聚合）
 * 属性面板用它做「复用已有数据源」：同名只出现一次，并记录被几个节点使用
 * options.excludeId 用于跳过当前节点自身的绑定
 */
export function collectSources(doc, options = {}) {
  const excludeId = options.excludeId || '';
  const map = new Map();

  const visit = (node) => {
    if (!node) return;
    const binding = node.data;
    if (node.id !== excludeId && binding && binding.name) {
      const name = String(binding.name);
      const exist = map.get(name);
      if (exist) {
        exist.count += 1;
      } else {
        map.set(name, {
          name,
          kind: binding.kind || 'static',
          url: binding.url || '',
          method: binding.method || 'GET',
          pick: binding.pick || '',
          params: binding.params || null,
          headers: binding.headers || null,
          sample: binding.sample || '',
          value: binding.value,
          expr: binding.expr || '',
          nodeId: node.id,
          count: 1,
        });
      }
    }
    Object.values(node.slots || {}).forEach((list) => (list || []).forEach(visit));
  };

  visit(doc);
  return [...map.values()];
}
