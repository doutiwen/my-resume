// 阶段 3 回归：节点级循环（repeat）与条件容器（LcIf）
import { describe, expect, it } from 'vitest';
import { GROUP } from '../constants';
import { defineManifest } from '../manifest';
import { WidgetRegistry } from '../registry';
import { getErrors, normalizeNode, validateDocument } from '../validate';
import { analyze } from '../analyzer';
import {
  createRepeatLocal,
  createScopedContext,
  mergeScope,
  readRepeat,
  repeatKey,
  resolveRepeatList,
} from '../local-scope';

// 构造循环节点：静态数组 + repeat 配置 + 子节点引用当前项
function makeRepeatDoc() {
  return {
    id: 'root',
    type: 'LcPage',
    props: {},
    style: {},
    events: [],
    slots: {
      default: [
        {
          id: 'rows',
          type: 'LcBox',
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
                props: { text: '{{ row.name }}' },
                style: {},
                events: [],
              },
            ],
          },
        },
      ],
    },
  };
}

// 最小注册表：只关心条件容器的裸表达式声明
async function makeRegistry() {
  const registry = new WidgetRegistry();
  registry.registerProvider({
    id: 'test',
    sdkVersion: '1.0.0',
    mode: 'local',
    load: async () => [
      defineManifest({
        type: 'LcPage',
        title: '页面',
        group: GROUP.LAYOUT,
        container: { slots: [{ name: 'default' }] },
        propsSchema: [],
        loader: () => Promise.resolve({}),
      }),
      defineManifest({
        type: 'LcBox',
        title: '容器',
        group: GROUP.LAYOUT,
        container: { slots: [{ name: 'default' }] },
        propsSchema: [],
        loader: () => Promise.resolve({}),
      }),
      defineManifest({
        type: 'LcText',
        title: '文本',
        group: GROUP.BASE,
        propsSchema: [],
        loader: () => Promise.resolve({}),
      }),
      defineManifest({
        type: 'LcIf',
        title: '条件容器',
        group: GROUP.LAYOUT,
        container: { slots: [{ name: 'default' }] },
        propsSchema: [],
        // 声明 when 是裸表达式，静态分析据此抽取引用
        analysis: { expressions: ['when'] },
        loader: () => Promise.resolve({}),
      }),
    ],
  });
  await registry.hydrate();
  return registry;
}

describe('repeat 配置读取', () => {
  it('list 为空视为未启用循环', () => {
    expect(readRepeat({})).toBeNull();
    expect(readRepeat({ repeat: { list: '   ' } })).toBeNull();
    expect(readRepeat({ repeat: { list: 'data' } })).toEqual({
      list: 'data',
      itemName: 'item',
      indexName: 'index',
      keyField: 'id',
    });
  });

  it('列表表达式不是数组时按空列表处理', () => {
    const ctx = { evaluate: () => ({ not: 'array' }) };
    expect(resolveRepeatList({ list: 'data' }, ctx, null)).toEqual([]);
    expect(resolveRepeatList({ list: 'data' }, { evaluate: () => undefined }, null)).toEqual([]);
    expect(resolveRepeatList({ list: 'data' }, { evaluate: () => [1, 2] }, null)).toEqual([1, 2]);
  });

  it('局部变量可覆盖同名外层变量', () => {
    expect(mergeScope({ item: 1, index: 0 }, { item: 2 })).toEqual({ item: 2, index: 0 });
    expect(createRepeatLocal({ itemName: 'row', indexName: 'i' }, { id: 'A' }, 3, { row: null })).toEqual({
      row: { id: 'A' },
      i: 3,
    });
  });

  it('key 优先取业务字段，缺失时退回下标', () => {
    const config = { keyField: 'id' };
    expect(repeatKey(config, { id: 'A1' }, 0)).toBe('A1');
    expect(repeatKey(config, { name: 'x' }, 2)).toBe(2);
    expect(repeatKey(config, null, 5)).toBe(5);
  });

  it('带局部变量的上下文同时作用于插值与条件求值', () => {
    // 用一个可观察的桩上下文，确认局部变量被合并进去
    const calls = [];
    const ctx = {
      expr: (template, scope) => {
        calls.push(['expr', scope]);
        return template;
      },
      evaluate: (expression, scope) => {
        calls.push(['evaluate', scope]);
        return expression;
      },
    };
    const scoped = createScopedContext(ctx, { item: { id: 'A1' } });
    scoped.expr('{{ item.id }}', { data: 1 });
    scoped.evaluate('item.id');
    expect(calls[0][1]).toEqual({ item: { id: 'A1' }, data: 1 });
    expect(calls[1][1]).toEqual({ item: { id: 'A1' } });
    // 没有局部变量时上下文原样透传，避免产生多余引用
    expect(createScopedContext(ctx, null)).toBe(ctx);
  });
});

describe('repeat 的静态分析', () => {
  it('循环体内的 item 归为局部变量，不落成裸标识符节点', () => {
    const analysis = analyze(makeRepeatDoc());
    expect(analysis.nodes.some((item) => item.id === 'bare:row')).toBe(false);

    const cell = analysis.edges.filter((edge) => edge.to === 'cell');
    // 循环体内只读取局部变量，因此没有从虚拟节点进来的边
    expect(cell).toEqual([]);
    // 循环列表读的是节点自己的 data，不会误连到全局数据源
    expect(analysis.byRef['source:orders'].producers).toEqual(['rows']);
    expect(analysis.byRef['source:orders'].consumers).toEqual([]);
  });

  it('循环列表与条件表达式的引用都进数据流图', async () => {
    const registry = await makeRegistry();
    const doc = {
      id: 'root',
      type: 'LcPage',
      props: {},
      style: {},
      events: [],
      state: { tab: 'a' },
      slots: {
        default: [
          {
            id: 'if1',
            type: 'LcIf',
            props: { when: 'state.tab === "a"' },
            style: {},
            events: [],
            slots: { default: [] },
          },
        ],
      },
    };
    const analysis = analyze(doc, { registry });
    expect(analysis.errors).toEqual([]);
    expect(analysis.byRef['state:tab'].consumers).toContain('if1');
  });
});

describe('repeat 文档校验', () => {
  it('缺少 list 只提示，不阻断文档', async () => {
    const registry = await makeRegistry();
    const doc = makeRepeatDoc();
    doc.slots.default[0].repeat = { itemName: 'row' };
    const issues = validateDocument(doc, registry);
    expect(getErrors(issues)).toEqual([]);
    expect(issues.some((issue) => issue.message.includes('list'))).toBe(true);
  });

  it('合法的循环配置可以通过校验', async () => {
    const registry = await makeRegistry();
    expect(getErrors(validateDocument(makeRepeatDoc(), registry))).toEqual([]);
  });

  it('变量名不合法时报错', async () => {
    const registry = await makeRegistry();
    const doc = makeRepeatDoc();
    doc.slots.default[0].repeat = { list: 'data', itemName: '' };
    const errors = getErrors(validateDocument(doc, registry));
    expect(errors.some((issue) => issue.message.includes('itemName'))).toBe(true);
  });

  it('归一化补齐循环默认变量名', () => {
    const next = normalizeNode({ id: 'n', type: 'LcText', repeat: { list: 'data' } });
    expect(next.repeat).toEqual({
      list: 'data',
      itemName: 'item',
      indexName: 'index',
      keyField: 'id',
    });
    // list 为空的循环配置在归一化时被丢弃
    expect(normalizeNode({ id: 'n', type: 'LcText', repeat: { list: '' } }).repeat).toBeUndefined();
  });
});
