// 空白页面模板：清空画布与新建文档时使用
import { DOC_VERSION, createId } from '../core/index.js';

export function createEmptyPage() {
  return {
    id: createId('page'),
    type: 'LcPage',
    version: DOC_VERSION,
    props: { title: '未命名页面' },
    style: { padding: 24, background: '#ffffff', radius: 12 },
    events: [],
    slots: { default: [] },
  };
}
