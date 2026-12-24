// 文档校验与归一化：所有外部来源（本地存储、JSON 导入、远端模板）都必须先过这里
import { DATA_KIND, DOC_VERSION, OP } from './constants';

const OP_VALUES = Object.values(OP);
const DATA_KIND_VALUES = Object.values(DATA_KIND);
const META_KEYS = ['name', 'locked', 'hidden'];
// 循环配置允许的键：list 必填，其余都有默认值
const REPEAT_KEYS = ['list', 'itemName', 'indexName', 'keyField'];

function isPlainObject(value) {
  return Object.prototype.toString.call(value) === '[object Object]';
}

function push(issues, path, message) {
  issues.push({ path, level: 'error', message });
}

function warn(issues, path, message) {
  issues.push({ path, level: 'warning', message });
}

// 校验循环配置：list 是唯一必填项，变量名留空时由归一化补默认值
function validateRepeat(repeat, path, issues) {
  if (!isPlainObject(repeat)) {
    push(issues, path, 'repeat 必须是对象');
    return;
  }
  if (typeof repeat.list !== 'string' || !repeat.list.trim()) {
    // 刚启用循环还没填表达式时只提示，不阻断整份文档
    warn(issues, `${path}.list`, '循环缺少 list 表达式，暂不会展开');
  }
  for (const key of ['itemName', 'indexName', 'keyField']) {
    if (repeat[key] != null && (typeof repeat[key] !== 'string' || !repeat[key].trim())) {
      push(issues, `${path}.${key}`, `${key} 必须是非空字符串`);
    }
  }
  Object.keys(repeat).forEach((key) => {
    if (!REPEAT_KEYS.includes(key)) warn(issues, `${path}.${key}`, '未知的循环配置字段');
  });
}

// 校验单个节点，递归检查插槽
function validateNode(node, registry, path, issues, seenIds) {
  if (!isPlainObject(node)) {
    push(issues, path, '节点必须是对象');
    return;
  }
  // 稳定 id
  if (typeof node.id !== 'string' || !node.id) {
    push(issues, `${path}.id`, '缺少字符串类型的 id');
  } else if (seenIds.has(node.id)) {
    push(issues, `${path}.id`, `id 重复: ${node.id}`);
  } else {
    seenIds.add(node.id);
  }
  // 组件类型必须已注册
  if (typeof node.type !== 'string' || !node.type) {
    push(issues, `${path}.type`, '缺少字符串类型的 type');
    return;
  }
  const manifest = registry && registry.get ? registry.get(node.type) : null;
  if (!manifest) {
    push(issues, `${path}.type`, `组件类型未注册: ${node.type}`);
  }
  // 四分区基础校验
  if (!isPlainObject(node.props)) {
    push(issues, `${path}.props`, 'props 必须是对象');
  }
  if (!isPlainObject(node.style)) {
    push(issues, `${path}.style`, 'style 必须是对象');
  }
  if (!Array.isArray(node.events)) {
    push(issues, `${path}.events`, 'events 必须是数组');
  } else {
    node.events.forEach((binding, index) => {
      const bindingPath = `${path}.events[${index}]`;
      if (!binding || typeof binding.on !== 'string' || !binding.on) {
        push(issues, bindingPath, '事件缺少 on 字段');
        return;
      }
      if (!Array.isArray(binding.actions)) {
        push(issues, `${bindingPath}.actions`, 'actions 必须是数组');
        return;
      }
      binding.actions.forEach((action, actionIndex) => {
        const actionPath = `${bindingPath}.actions[${actionIndex}]`;
        if (!OP_VALUES.includes(action?.type)) {
          push(issues, `${actionPath}.type`, `未知动作类型: ${action?.type}`);
        }
        if (action?.target != null && typeof action.target !== 'string') {
          push(issues, `${actionPath}.target`, 'target 必须是字符串');
        }
      });
    });
  }
  // 数据绑定
  if (node.data != null) {
    if (!isPlainObject(node.data)) {
      push(issues, `${path}.data`, 'data 必须是对象');
    } else {
      if (!DATA_KIND_VALUES.includes(node.data.kind)) {
        push(issues, `${path}.data.kind`, `未知数据源类型: ${node.data.kind}`);
      }
      if (node.data.kind === DATA_KIND.STATIC && !('value' in node.data)) {
        push(issues, `${path}.data.value`, '静态数据缺少 value');
      }
      if (node.data.kind === DATA_KIND.HTTP && !node.data.url) {
        push(issues, `${path}.data.url`, 'HTTP 数据源缺少 url');
      }
      // 查询参数与请求头都按对象存，值统一成字符串
      for (const key of ['params', 'headers']) {
        if (node.data[key] == null) continue;
        if (!isPlainObject(node.data[key])) {
          push(issues, `${path}.data.${key}`, `${key} 必须是对象`);
        }
      }
      if (node.data.kind === DATA_KIND.EXPR && !node.data.expr) {
        push(issues, `${path}.data.expr`, '表达式数据源缺少 expr');
      }
    }
  }
  // 循环配置：缺省表示不循环，一旦出现就必须合法
  if (node.repeat != null) validateRepeat(node.repeat, `${path}.repeat`, issues);
  // 编辑器元信息只允许约定的键
  if (node.meta != null) {
    if (!isPlainObject(node.meta)) {
      push(issues, `${path}.meta`, 'meta 必须是对象');
    } else {
      Object.keys(node.meta).forEach((key) => {
        if (!META_KEYS.includes(key)) warn(issues, `${path}.meta.${key}`, '未知的元信息字段');
      });
    }
  }
  // 插槽：非容器组件不允许出现 slots
  const hasSlots = node.slots != null;
  if (!manifest?.container) {
    if (hasSlots && Object.keys(node.slots || {}).length) {
      push(issues, `${path}.slots`, `${node.type} 不是容器组件，不能包含子节点`);
    }
    return;
  }
  if (!hasSlots) {
    warn(issues, `${path}.slots`, '容器组件缺少 slots，按空容器处理');
    return;
  }
  if (!isPlainObject(node.slots)) {
    push(issues, `${path}.slots`, 'slots 必须是对象');
    return;
  }
  const declared = manifest.container.slots.map((slot) => slot.name);
  for (const slotName of Object.keys(node.slots)) {
    if (!declared.includes(slotName)) {
      push(issues, `${path}.slots.${slotName}`, `未声明的插槽: ${slotName}`);
      continue;
    }
    const children = node.slots[slotName];
    if (!Array.isArray(children)) {
      push(issues, `${path}.slots.${slotName}`, '插槽内容必须是数组');
      continue;
    }
    children.forEach((child, index) => {
      validateNode(
        child,
        registry,
        `${path}.slots.${slotName}[${index}]`,
        issues,
        seenIds,
      );
    });
  }
}

/**
 * 校验整份文档
 * 返回 issues[]，level 为 error 时才视为不可用
 */
export function validateDocument(doc, registry) {
  const issues = [];
  const seenIds = new Set();
  validateNode(doc, registry, 'root', issues, seenIds);
  return issues;
}

// 只保留错误项，便于调用方快速判断
export function getErrors(issues) {
  return issues.filter((issue) => issue.level === 'error');
}

/**
 * 归一化循环配置
 * list 为空说明节点没有真正启用循环，直接丢弃整个字段
 */
export function normalizeRepeat(repeat) {
  if (!isPlainObject(repeat)) return undefined;
  if (typeof repeat.list !== 'string' || !repeat.list.trim()) return undefined;
  return {
    list: repeat.list,
    itemName: repeat.itemName || 'item',
    indexName: repeat.indexName || 'index',
    keyField: repeat.keyField || 'id',
  };
}

/**
 * 归一化节点：补默认值、保证四分区存在
 * 不丢弃已有属性，避免误删用户数据
 */
export function normalizeNode(node, manifest) {
  const defaults = typeof manifest?.defaultProps === 'function' ? manifest.defaultProps() : {};
  const defaultStyle =
    typeof manifest?.defaultStyle === 'function' ? manifest.defaultStyle() : {};
  return {
    ...node,
    version: node.version ?? DOC_VERSION,
    props: { ...defaults, ...(isPlainObject(node.props) ? node.props : {}) },
    style: { ...defaultStyle, ...(isPlainObject(node.style) ? node.style : {}) },
    events: Array.isArray(node.events) ? node.events : [],
    repeat: normalizeRepeat(node.repeat),
    slots: isPlainObject(node.slots) ? node.slots : undefined,
  };
}

// 递归归一化整棵树（导入、模板、旧版本数据都走这里）
export function normalizeDocument(doc, registry) {
  if (!isPlainObject(doc)) return doc;
  const manifest = registry?.get ? registry.get(doc.type) : null;
  const next = normalizeNode(doc, manifest);
  if (isPlainObject(next.slots)) {
    const slots = {};
    for (const slotName of Object.keys(next.slots)) {
      slots[slotName] = (next.slots[slotName] || []).map((child) =>
        normalizeDocument(child, registry),
      );
    }
    next.slots = slots;
  }
  return next;
}
