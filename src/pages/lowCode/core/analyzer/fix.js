// 一键修复：只处理"结果确定、不会丢失用户意图"的问题，返回新文档与修复记录
// 纯函数：不修改入参，便于撤销/重做与单测
import { cloneDocument, findNode, walk } from '../tree';
import { parseFieldPath, readAtPath } from './lint';

// 按字段路径写回值，路径失效时返回 false 并交给调用方跳过
function writeAtPath(root, segments, value) {
  if (!segments.length) return false;
  let cursor = root;
  for (let i = 0; i < segments.length - 1; i += 1) {
    cursor = cursor?.[segments[i]];
    if (cursor == null) return false;
  }
  cursor[segments[segments.length - 1]] = value;
  return true;
}

// 把无法解析的 {{ ... }} 降级成纯文本：页面不再抛错，原文仍可读
function degradeTemplate(value, offset, body) {
  if (typeof value !== 'string') return null;
  const start = value.lastIndexOf('{{', offset);
  const end = value.indexOf('}}', offset);
  if (start < 0 || end < 0 || end < offset) return null;
  const text = body != null ? String(body).trim() : value.slice(start + 2, end).trim();
  return value.slice(0, start) + text + value.slice(end + 2);
}

/**
 * 应用可自动修复的问题
 * issues 来自 lint()，只处理 fixable 为真的条目
 * 返回 { doc, applied }，applied 中的 path 与 issue 一一对应，便于提示用户改了什么
 */
export function applyFixes(doc, issues) {
  const next = cloneDocument(doc);
  const applied = [];

  const stateKeys = new Set();
  const removals = new Set();
  const rewrites = [];

  for (const issue of issues || []) {
    if (!issue?.fixable) continue;
    if (issue.rule === 'undefined-state' && issue.data?.key) {
      stateKeys.add(issue.data.key);
    } else if (issue.rule === 'dangling-target' && issue.data) {
      const { nodeId, bindingIndex, actionIndex } = issue.data;
      removals.add(`${nodeId}|${bindingIndex}|${actionIndex}`);
      applied.push(issue);
    } else if (issue.rule === 'expression-syntax' && issue.data) {
      rewrites.push(issue);
    }
  }

  // ① 模板降级：先改字符串，再删动作，避免删除导致下标漂移
  for (const issue of rewrites) {
    const target = findNode(next, issue.nodeId);
    if (!target) continue;
    const segments = parseFieldPath(issue.data.fieldPath);
    const current = readAtPath(target.node, segments);
    const replaced = degradeTemplate(current, issue.data.offset, issue.data.text);
    if (replaced == null) continue;
    if (writeAtPath(target.node, segments, replaced)) applied.push(issue);
  }

  // ② 移除悬空动作：按节点聚合后整组过滤，一次遍历完成
  if (removals.size) {
    walk(next, (node) => {
      (node.events || []).forEach((binding, bindingIndex) => {
        if (!binding || !Array.isArray(binding.actions)) return;
        binding.actions = binding.actions.filter(
          (_, actionIndex) => !removals.has(`${node.id}|${bindingIndex}|${actionIndex}`),
        );
      });
    });
  }

  // ③ 状态补初始值：补齐后读取方至少能拿到 null，而不是 undefined
  if (stateKeys.size) {
    next.state = { ...(next.state || {}) };
    stateKeys.forEach((key) => {
      if (!Object.prototype.hasOwnProperty.call(next.state, key)) next.state[key] = null;
    });
    // 按 key 补一条记录，方便面板说明"补了哪些状态"
    stateKeys.forEach((key) => applied.push({ rule: 'state-initial', path: `state.${key}`, message: `补充初始状态 ${key}` }));
  }

  return { doc: next, applied };
}
