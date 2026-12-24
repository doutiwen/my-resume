// 发布检查回归：分组、内容检查与可修复项都要稳定
import { describe, expect, it } from 'vitest';
import { buildPublishCheck } from '../publish-check';
import { createShareUrl, decodeShareToken } from '../share';
import pageManifest from '../../widgets/builtin/lc-page/manifest';
import textManifest from '../../widgets/builtin/lc-text/manifest';
import buttonManifest from '../../widgets/builtin/lc-button/manifest';
import dialogManifest from '../../widgets/builtin/lc-dialog/manifest';
import pagesManifest from '../../widgets/builtin/lc-pages/manifest';
import formManifest from '../../widgets/builtin/lc-form/manifest';

const MANIFESTS = [pageManifest, textManifest, buttonManifest, dialogManifest, pagesManifest, formManifest];

const registry = {
  get: (type) => MANIFESTS.find((item) => item.type === type) || null,
};

function makeDoc(children = [], rootPatch = {}) {
  return {
    id: 'root',
    type: 'LcPage',
    version: 1,
    props: { title: '测试页面' },
    style: {},
    events: [],
    slots: { default: children },
    ...rootPatch,
  };
}

function textNode(id, text) {
  return { id, type: 'LcText', version: 1, props: { text }, style: {}, events: [] };
}

describe('buildPublishCheck', () => {
  it('正常页面五项检查全部通过', () => {
    const result = buildPublishCheck(makeDoc([textNode('t1', '一段文本')]), registry);
    expect(result.groups.map((group) => group.key)).toEqual([
      'expression',
      'state',
      'event',
      'variable',
      'content',
    ]);
    expect(result.totals).toEqual({ errors: 0, warnings: 0, passed: 5, total: 5 });
  });

  it('空页面与空标题归入页面内容检查', () => {
    const result = buildPublishCheck(makeDoc([], { props: { title: '' } }), registry);
    const content = result.groups.find((group) => group.key === 'content');
    expect(content.status).toBe('warning');
    expect(content.items.map((issue) => issue.rule)).toEqual(['empty-page', 'missing-title']);
    expect(result.totals.warnings).toBe(2);
    expect(result.totals.passed).toBe(4);
  });

  it('悬空 target 归入表达式与动作，并标记可修复', () => {
    const button = {
      id: 'b1',
      type: 'LcButton',
      version: 1,
      props: { text: '点我' },
      style: {},
      events: [
        { on: 'click', actions: [{ type: 'setProps', target: 'missing', payload: { text: 'x' } }] },
      ],
    };
    const result = buildPublishCheck(makeDoc([button]), registry);
    const expression = result.groups.find((group) => group.key === 'expression');
    expect(expression.status).toBe('error');
    expect(expression.items[0].rule).toBe('dangling-target');
    expect(result.fixable).toBe(1);
    expect(result.totals.errors).toBe(1);
  });

  it('裸变量归入变量引用检查', () => {
    const result = buildPublishCheck(makeDoc([textNode('t1', '{{ foo }}')]), registry);
    const variable = result.groups.find((group) => group.key === 'variable');
    expect(variable.status).toBe('warning');
    expect(variable.items[0].rule).toBe('unknown-variable');
  });
});

// 新能力相关的检查项：弹层入口与关闭、多页空白页、表单提交去处、数据源示例
function dialogNode(events = []) {
  return {
    id: 'd1',
    type: 'LcDialog',
    version: 1,
    props: { visible: false, title: '详情' },
    style: {},
    events,
  };
}

describe('发布检查覆盖弹层/多页/表单/数据源', () => {
  it('弹层没有打开入口时提示', () => {
    const result = buildPublishCheck(makeDoc([dialogNode()]), registry);
    const content = result.groups.find((group) => group.key === 'content');
    expect(content.items.map((issue) => issue.rule)).toContain('dialog-unopened');
    expect(content.items.some((issue) => issue.rule === 'dialog-no-close')).toBe(false);
  });

  it('有动作打开弹层后，改为提示缺少关闭动作', () => {
    const button = {
      id: 'b1',
      type: 'LcButton',
      version: 1,
      props: { text: '打开' },
      style: {},
      events: [
        { on: 'click', actions: [{ type: 'setProps', target: 'd1', payload: { visible: true } }] },
      ],
    };
    const result = buildPublishCheck(makeDoc([dialogNode(), button]), registry);
    const content = result.groups.find((group) => group.key === 'content');
    const rules = content.items.map((issue) => issue.rule);
    expect(rules).not.toContain('dialog-unopened');
    expect(rules).toContain('dialog-no-close');

    const closeEvent = [
      { on: 'close', actions: [{ type: 'setProps', target: 'd1', payload: { visible: false } }] },
    ];
    const fixed = buildPublishCheck(makeDoc([dialogNode(closeEvent), button]), registry);
    const fixedRules = fixed.groups
      .find((group) => group.key === 'content')
      .items.map((issue) => issue.rule);
    expect(fixedRules).not.toContain('dialog-no-close');
  });

  it('多页容器存在空白页时提示具体页面', () => {
    const pages = {
      id: 'pg',
      type: 'LcPages',
      version: 1,
      props: {
        pages: [
          { key: 'page1', title: '首页' },
          { key: 'page2', title: '关于' },
        ],
        activeKey: 'page1',
      },
      style: {},
      events: [],
      slots: { page1: [textNode('t1', '有内容')], page2: [] },
    };
    const result = buildPublishCheck(makeDoc([pages]), registry);
    const content = result.groups.find((group) => group.key === 'content');
    const issue = content.items.find((item) => item.rule === 'empty-page-slot');
    expect(issue).toBeTruthy();
    expect(issue.message).toContain('关于');
  });

  it('表单没有接口也没有 submit 动作时提示，配置后消失', () => {
    const form = {
      id: 'f1',
      type: 'LcForm',
      version: 1,
      props: { submitUrl: '' },
      style: {},
      events: [],
      slots: { default: [] },
    };
    const draft = buildPublishCheck(makeDoc([form]), registry);
    expect(
      draft.groups.find((group) => group.key === 'content').items.map((issue) => issue.rule),
    ).toContain('form-no-submit');

    const withUrl = JSON.parse(JSON.stringify(form));
    withUrl.props.submitUrl = '/api/form';
    expect(
      buildPublishCheck(makeDoc([withUrl]), registry)
        .groups.find((group) => group.key === 'content')
        .items.map((issue) => issue.rule),
    ).not.toContain('form-no-submit');
  });

  it('HTTP 数据源没有示例响应时归入状态与数据源', () => {
    const node = {
      id: 'h1',
      type: 'LcText',
      version: 1,
      props: { text: '内容' },
      style: {},
      events: [],
      data: { kind: 'http', name: 'orders', url: '/api/x' },
    };
    const result = buildPublishCheck(makeDoc([node]), registry);
    expect(result.groups.find((group) => group.key === 'state').items.map((i) => i.rule)).toContain(
      'http-no-sample',
    );
    // 内容组不重复统计同一条问题
    expect(
      result.groups.find((group) => group.key === 'content').items.map((i) => i.rule),
    ).not.toContain('http-no-sample');
  });
});

// 发布闸口：未注册组件必须拦在导出之前
describe('发布检查覆盖未注册组件', () => {
  const ghost = { id: 'ghost', type: 'LcGhost', version: 1, props: {}, style: {}, events: [] };

  it('未注册的组件类型算错误', () => {
    const result = buildPublishCheck(makeDoc([ghost]), registry);
    const content = result.groups.find((group) => group.key === 'content');
    expect(content.status).toBe('error');
    const issue = content.items.find((item) => item.rule === 'unknown-widget');
    expect(issue).toBeTruthy();
    expect(issue.message).toContain('LcGhost');
    // 错误会阻断导出
    expect(result.totals.errors).toBe(1);
  });

  it('不传注册表时跳过组件检查，避免整页误报', () => {
    const result = buildPublishCheck(makeDoc([ghost]));
    expect(result.totals.errors).toBe(0);
    expect(
      result.groups.find((group) => group.key === 'content').items.map((item) => item.rule),
    ).not.toContain('unknown-widget');
  });
});

// 路径闭合：检查通过的文档能直接生成可访问链接，且链接能还原成同一份文档
describe('发布路径闭合', () => {
  it('检查通过后生成的链接可解码回原文档', async () => {
    const doc = makeDoc([textNode('t1', '一段文本')]);
    const check = buildPublishCheck(doc, registry);
    expect(check.totals.errors).toBe(0);

    const share = await createShareUrl(doc, { origin: 'https://example.com' });
    expect(share.url).toBe(`https://example.com/lowcodePreview#doc=${share.token}`);
    await expect(decodeShareToken(share.token)).resolves.toEqual(doc);
  });
});
