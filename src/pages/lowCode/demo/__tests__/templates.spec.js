// 模板库回归：每套模板归一化后必须通过结构校验与发布检查，且 id 唯一
import { describe, expect, it } from 'vitest';
import { buildPublishCheck } from '../../editor/publish-check';
import { getErrors, normalizeDocument, validateDocument } from '../../core/validate';
import { TEMPLATES } from '../templates';
import pageManifest from '../../widgets/builtin/lc-page/manifest';
import boxManifest from '../../widgets/builtin/lc-box/manifest';
import textManifest from '../../widgets/builtin/lc-text/manifest';
import buttonManifest from '../../widgets/builtin/lc-button/manifest';
import imageManifest from '../../widgets/builtin/lc-image/manifest';
import dataViewManifest from '../../widgets/builtin/lc-data-view/manifest';
import chartManifest from '../../widgets/builtin/lc-chart/manifest';
import dataTableManifest from '../../widgets/builtin/lc-data-table/manifest';
import formManifest from '../../widgets/builtin/lc-form/manifest';
import formItemManifest from '../../widgets/builtin/lc-form-item/manifest';
import jsonViewManifest from '../../widgets/builtin/lc-json-view/manifest';
import tabsManifest from '../../widgets/builtin/lc-tabs/manifest';
import realtimeLineManifest from '../../widgets/builtin/lc-realtime-line/manifest';
import ifManifest from '../../widgets/builtin/lc-if/manifest';
import dialogManifest from '../../widgets/builtin/lc-dialog/manifest';

const manifestMap = new Map(
  [
    pageManifest,
    boxManifest,
    textManifest,
    buttonManifest,
    imageManifest,
    dataViewManifest,
    chartManifest,
    dataTableManifest,
    formManifest,
    formItemManifest,
    jsonViewManifest,
    tabsManifest,
    realtimeLineManifest,
    ifManifest,
    dialogManifest,
  ].map((manifest) => [manifest.type, manifest]),
);

const registry = {
  get: (type) => manifestMap.get(type) || null,
};

const cases = TEMPLATES.map((item) => [item.title, item]);

describe('场景模板', () => {
  it('模板 id 与根节点 id 都唯一', () => {
    const templateIds = TEMPLATES.map((item) => item.id);
    expect(new Set(templateIds).size).toBe(templateIds.length);

    const rootIds = TEMPLATES.map((item) => normalizeDocument(item.create(), registry).id);
    expect(new Set(rootIds).size).toBe(rootIds.length);
  });

  it.each(cases)('%s 通过文档校验', (_, item) => {
    const doc = normalizeDocument(item.create(), registry);
    expect(getErrors(validateDocument(doc, registry))).toEqual([]);
  });

  it.each(cases)('%s 通过发布检查', (_, item) => {
    const doc = normalizeDocument(item.create(), registry);
    const result = buildPublishCheck(doc, registry);
    expect(result.totals.errors).toBe(0);
    // 空白页会命中「页面为空」提示，其余模板不应有警告
    expect(result.totals.warnings).toBe(item.id === 'blank' ? 1 : 0);
  });
});
