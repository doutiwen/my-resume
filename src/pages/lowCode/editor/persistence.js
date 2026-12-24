// 本地持久化：刷新后恢复画布内容
import { getErrors, validateDocument } from '../core/validate';

const STORAGE_KEY = 'lc-document-v1';
const SNAPSHOT_KEY = 'lc-snapshots-v1';

// 版本快照上限：超过后淘汰最旧的一条
export const SNAPSHOT_LIMIT = 8;

// 读取并校验；数据不合法时返回 null，避免把坏数据灌进编辑器
export function loadDocument(registry) {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const doc = JSON.parse(raw);
    if (getErrors(validateDocument(doc, registry)).length) return null;
    return doc;
  } catch {
    return null;
  }
}

export function saveDocument(doc) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(doc));
  } catch {
    // 存储不可用时静默降级，不影响编辑
  }
}

// 读取全部快照，按保存时间倒序
export function listSnapshots() {
  try {
    const raw = localStorage.getItem(SNAPSHOT_KEY);
    const list = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(list)) return [];
    return list
      .filter((item) => item && item.id && item.doc)
      .sort((a, b) => b.savedAt - a.savedAt);
  } catch {
    return [];
  }
}

// 保存当前文档为命名版本；容量不足时抛出可读错误
export function saveSnapshot(doc, name) {
  const previous = listSnapshots();
  const entry = {
    id: `snap_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: String(name || '').trim() || `版本 ${new Date().toLocaleString()}`,
    savedAt: Date.now(),
    doc: JSON.parse(JSON.stringify(doc)),
  };
  const next = [entry, ...previous].slice(0, SNAPSHOT_LIMIT);

  try {
    localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(next));
  } catch {
    // 先淘汰最旧的一条再试一次，仍失败则交给调用方提示
    try {
      localStorage.setItem(
        SNAPSHOT_KEY,
        JSON.stringify(next.slice(0, Math.max(1, next.length - 1))),
      );
    } catch {
      throw new Error('本地存储空间不足，无法保存版本');
    }
  }

  return entry;
}

// 删除一个快照
export function removeSnapshot(id) {
  const next = listSnapshots().filter((item) => item.id !== id);
  try {
    localStorage.setItem(SNAPSHOT_KEY, JSON.stringify(next));
  } catch {
    // 删除失败时保持原状，下一次读取仍会得到旧列表
  }
  return next;
}
