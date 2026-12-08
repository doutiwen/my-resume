// 代码生成回归：可运行 HTML 与 Vue 组件
import { describe, expect, it } from 'vitest';
import { generateRunnableHtml, generateVueSFC } from '../codegen';

const doc = {
  id: 'root',
  type: 'LcPage',
  version: 1,
  props: { title: '测试页' },
  style: { padding: 16, background: '#fff' },
  state: { greeting: '你好' },
  events: [],
  meta: { name: '页面' },
  slots: {
    default: [
      {
        id: 'box',
        type: 'LcBox',
        version: 1,
        props: {},
        style: { padding: 8 },
        events: [],
        slots: {
          default: [
            {
              id: 'txt',
              type: 'LcText',
              version: 1,
              props: { text: '你好 {{ data.title }}' },
              style: { fontSize: 16 },
              events: [],
              data: { kind: 'static', value: { title: '世界' } },
            },
            {
              id: 'btn',
              type: 'LcButton',
              version: 1,
              props: { text: '点我' },
              style: {},
              events: [
                { on: 'click', actions: [{ type: 'setProps', target: 'txt', payload: { text: '已点击' } }] },
              ],
            },
          ],
        },
      },
    ],
  },
};

describe('generateRunnableHtml', () => {
  const html = generateRunnableHtml(doc);

  it('自包含：不引用任何外部脚本', () => {
    expect(html).toContain('id="lc-root"');
    expect(html).not.toMatch(/<script[^>]+src=/);
    expect(html).not.toContain('unpkg');
    expect(html).not.toContain('cdn');
  });

  it('包含文档数据与动作运行时代码', () => {
    expect(html).toContain('var DOC =');
    expect(html).toContain('runActions');
    expect(html).toContain('setProps');
    // 导出运行时需支持状态、数据源与消息
    expect(html).toContain('setState');
    expect(html).toContain('loadSources');
    expect(html).toContain('emitChannel');
    expect(html).toContain('SOURCES');
  });

  it('保留页面初始状态', () => {
    expect(html).toContain('"state"');
  });

  it('剔除编辑器元信息，保留数据源绑定用于运行时加载', () => {
    expect(html).not.toContain('"meta"');
    expect(html).toContain('__binding');
  });

  it('内联表达式内核，导出页支持算术与函数', () => {
    expect(html).toContain('function evaluate');
    expect(html).toContain('function resolveTemplate');
    expect(html).toContain('FUNCTIONS');
    // 内联后不应残留 ESM 导出语法
    expect(html).not.toContain('export function');
  });
});

describe('generateVueSFC', () => {
  const sfc = generateVueSFC(doc);

  it('生成 template 与样式', () => {
    expect(sfc).toContain('<template>');
    expect(sfc).toContain('<section class="lc-page"');
    expect(sfc).toContain('<div class="lc-box"');
    expect(sfc).toContain('<button class="lc-button"');
    expect(sfc).toContain('<style scoped>');
  });

  it('内联样式与文本正确转义', () => {
    expect(sfc).toContain('padding:16px');
    expect(sfc).toContain('你好 {{ data.title }}');
  });
});

// 阶段 3：循环与条件在两种导出产物中的表现
const repeatDoc = {
  id: 'root',
  type: 'LcPage',
  version: 1,
  props: {},
  style: {},
  state: { tab: 'a' },
  events: [],
  slots: {
    default: [
      {
        id: 'rows',
        type: 'LcBox',
        version: 1,
        props: {},
        style: {},
        events: [],
        data: { kind: 'static', name: 'orders', value: [{ id: 'A1', name: '订单 A' }] },
        repeat: { list: 'data', itemName: 'row', indexName: 'i', keyField: 'id' },
        slots: {
          default: [
            {
              id: 'cell',
              type: 'LcText',
              version: 1,
              props: { text: '{{ row.name }}' },
              style: {},
              events: [],
            },
          ],
        },
      },
      {
        id: 'cond',
        type: 'LcIf',
        version: 1,
        props: { when: 'state.tab === "a"' },
        style: {},
        events: [],
        slots: {
          default: [
            { id: 'inside', type: 'LcText', version: 1, props: { text: '条件内容' }, style: {}, events: [] },
          ],
        },
      },
    ],
  },
};

describe('循环与条件的导出', () => {
  const html = generateRunnableHtml(repeatDoc);

  it('可运行 HTML 带上循环与条件的运行时分支', () => {
    expect(html).toContain('function buildOne');
    expect(html).toContain('node.repeat');
    expect(html).toContain("node.type === 'LcIf'");
  });

  it('Vue 静态导出把循环固化成 v-for 常量', () => {
    const sfc = generateVueSFC(repeatDoc, {
      evaluate: (expression, scope) => (expression === 'data' ? scope.data : 'a'),
    });
    expect(sfc).toContain('v-for="(row, i) in REPEAT_1"');
    expect(sfc).toContain(':key="row.id"');
    expect(sfc).toContain('const REPEAT_1 = [{"id":"A1","name":"订单 A"}]');
    // 循环体里的插值保持原样，交给 Vue 解析
    expect(sfc).toContain('{{ row.name }}');
  });

  it('条件不成立时省略整块内容', () => {
    const sfc = generateVueSFC(repeatDoc, { evaluate: () => [] });
    const falseSfc = generateVueSFC(repeatDoc, {
      evaluate: (expression) => (expression === 'state.tab === "a"' ? false : []),
    });
    expect(falseSfc).toContain('条件不成立');
    expect(falseSfc).not.toContain('条件内容');
    // 求值拿不到值时不误删内容
    expect(sfc).toContain('条件内容');
  });
});
