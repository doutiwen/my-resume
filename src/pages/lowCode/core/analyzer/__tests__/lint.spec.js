// DSL 诊断回归：规则命中、可修复性标记、一键修复结果
import { describe, expect, it } from 'vitest';
import { analyze, applyFixes, lint } from '..';
import { findNode } from '../../tree';
import demoPage from '../../../demo/basic-page';

function makeDoc(children, extra = {}) {
  return {
    id: 'root',
    type: 'LcPage',
    props: {},
    style: {},
    events: [],
    slots: { default: children },
    ...extra,
  };
}

// 只有一个按钮的文档，事件按需传入
function makeButton(actions) {
  return {
    id: 'btn',
    type: 'LcButton',
    props: {},
    style: {},
    events: [{ on: 'click', actions }],
  };
}

describe('lint 规则', () => {
  it('示例页本身没有诊断问题', () => {
    const report = lint(demoPage);
    expect(report.issues).toEqual([]);
    expect(report.counts).toEqual({ error: 0, warning: 0, fixable: 0 });
  });

  it('动作指向不存在的节点时报错，并可一键移除', () => {
    const doc = makeDoc([
      makeButton([{ type: 'setProps', target: 'gone', payload: { text: 'x' } }]),
    ]);
    const report = lint(doc);
    expect(report.issues).toHaveLength(1);
    expect(report.issues[0]).toMatchObject({
      rule: 'dangling-target',
      level: 'error',
      fixable: true,
      nodeId: 'btn',
    });

    const fixed = applyFixes(doc, report.issues);
    expect(fixed.applied).toHaveLength(1);
    expect(findNode(fixed.doc, 'btn').node.events[0].actions).toEqual([]);
    // 原文档保持不变，撤销/重做才有依据
    expect(doc.slots.default[0].events[0].actions).toHaveLength(1);
    expect(lint(fixed.doc).issues).toEqual([]);
  });

  it('读取没有写入方也没有初始值的状态时告警，并可补初始值', () => {
    const doc = makeDoc([
      { id: 't', type: 'LcText', props: { text: '{{ state.missing }}' }, style: {}, events: [] },
    ]);
    const issues = lint(doc).issues;
    expect(issues.map((item) => item.rule)).toEqual(['undefined-state']);
    expect(issues[0].fixable).toBe(true);

    const fixed = applyFixes(doc, issues);
    expect(fixed.doc.state).toEqual({ missing: null });
    expect(lint(fixed.doc).issues).toEqual([]);
  });

  it('有初始值的状态不算未定义', () => {
    const doc = makeDoc(
      [{ id: 't', type: 'LcText', props: { text: '{{ state.ready }}' }, style: {}, events: [] }],
      { state: { ready: false } },
    );
    expect(lint(doc).issues).toEqual([]);
  });

  it('通道只有发送方时报死通道，只有接收方时报孤儿通道', () => {
    const dead = lint(makeDoc([makeButton([{ type: 'emit', payload: { channel: 'page:none' } }])]));
    expect(dead.issues.map((item) => item.rule)).toEqual(['dead-channel']);

    const orphan = lint(
      makeDoc([
        { id: 't', type: 'LcText', props: {}, style: {}, events: [{ on: 'message:page:void', actions: [] }] },
      ]),
    );
    expect(orphan.issues.map((item) => item.rule)).toEqual(['orphan-channel']);
  });

  it('同一数据源被多个节点发布且配置不一致时报重名', () => {
    const doc = makeDoc([
      { id: 'a', type: 'LcText', props: {}, style: {}, events: [], data: { kind: 'static', name: 'rows', value: [] } },
      { id: 'b', type: 'LcText', props: {}, style: {}, events: [], data: { kind: 'static', name: 'rows', value: [{ id: 1 }] } },
    ]);
    const issues = lint(doc).issues;
    expect(issues.map((item) => item.rule)).toEqual(['duplicate-source']);
    expect(issues[0].message).toContain('2 个节点');
  });

  it('配置一致的同名数据源属于有意复用，不报重名', () => {
    const shared = {
      kind: 'http',
      name: 'orders',
      url: '/api/orders',
      method: 'GET',
      pick: 'data.list',
    };
    const doc = makeDoc([
      { id: 'a', type: 'LcText', props: {}, style: {}, events: [], data: { ...shared } },
      { id: 'b', type: 'LcChart', props: {}, style: {}, events: [], data: { ...shared } },
    ]);
    expect(lint(doc).issues).toEqual([]);
  });

  it('读取不存在的数据源时报错且不可自动修复', () => {
    const doc = makeDoc([
      { id: 't', type: 'LcChart', props: { title: '{{ sources.ghost }}' }, style: {}, events: [] },
    ]);
    const issues = lint(doc).issues;
    expect(issues.map((item) => item.rule)).toEqual(['undefined-source']);
    expect(issues[0].fixable).toBe(false);
  });

  it('模板语法错误可降级为纯文本，裸表达式字段只报不修', () => {
    const doc = makeDoc([
      { id: 't', type: 'LcText', props: { text: '前缀 {{ state. }}' }, style: {}, events: [] },
      { id: 'box', type: 'LcBox', props: {}, style: {}, events: [], repeat: { list: 'state.' } },
    ]);
    const report = lint(doc);
    const syntax = report.issues.filter((item) => item.rule === 'expression-syntax');
    expect(syntax).toHaveLength(2);
    expect(syntax.find((item) => item.nodeId === 't').fixable).toBe(true);
    expect(syntax.find((item) => item.nodeId === 'box').fixable).toBe(false);

    const fixed = applyFixes(doc, report.issues);
    expect(findNode(fixed.doc, 't').node.props.text).toBe('前缀 state.');
    // 只修了模板字段，裸表达式保持原样
    expect(fixed.applied).toHaveLength(1);
  });

  it('裸标识符不在局部作用域时报未知变量', () => {
    const doc = makeDoc([
      { id: 't', type: 'LcText', props: { text: '{{ total }}' }, style: {}, events: [] },
    ]);
    const issues = lint(doc).issues;
    expect(issues.map((item) => item.rule)).toEqual(['unknown-variable']);
    expect(issues[0].message).toContain('total');
  });

  it('组件声明的内部通道不会被当成死通道', () => {
    const registry = {
      get: (type) =>
        type === 'LcRealtimeLine'
          ? { analysis: { channels: [{ prop: 'channel', mode: 'subscribe' }] } }
          : null,
    };
    const doc = makeDoc([
      makeButton([{ type: 'emit', payload: { channel: 'page:metric' } }]),
      { id: 'line', type: 'LcRealtimeLine', props: { channel: 'page:metric' }, style: {}, events: [] },
    ]);
    expect(lint(doc, { registry }).issues).toEqual([]);
  });

  it('复用外部传入的引用图，避免重复分析', () => {
    const doc = makeDoc([makeButton([{ type: 'emit', payload: { channel: 'page:none' } }])]);
    const analysis = analyze(doc);
    const report = lint(doc, { analysis });
    expect(report.analysis).toBe(analysis);
    expect(report.issues[0].rule).toBe('dead-channel');
  });
});
