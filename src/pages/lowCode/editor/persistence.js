// 本地持久化：刷新后恢复画布内容
import { getErrors, validateDocument } from '../core/validate';

const STORAGE_KEY = 'lc-document-v1';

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

export function clearSavedDocument() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // 忽略
  }
}
