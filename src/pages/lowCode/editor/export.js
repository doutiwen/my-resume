// 导出：schema JSON（可运行 HTML 与 Vue 组件见 codegen.js）
import { cloneDocument } from '../core/tree';
import { getErrors, validateDocument } from '../core/validate';

// 导出 schema JSON（导出前做一次校验）
export function exportSchema(store, registry, filename = 'page-schema.json') {
  const doc = cloneDocument(store.root);
  const errors = getErrors(validateDocument(doc, registry));
  const blob = new Blob([JSON.stringify(doc, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
  return errors;
}
