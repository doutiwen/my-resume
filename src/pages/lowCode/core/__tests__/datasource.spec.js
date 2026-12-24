// 数据源向导回归：示例响应解析、字段推断、引用拼接与取值路径
import { describe, expect, it } from 'vitest';
import {
  collectSources,
  fieldRef,
  flattenFields,
  fromKeyValueRows,
  inferColumns,
  insertFieldRef,
  normalizeHeaders,
  parseSample,
  pickData,
  toKeyValueRows,
} from '../datasource';
import { resolveNodeData } from '../data-resolver';

const SAMPLE = {
  code: 0,
  data: {
    list: [{ id: 1, name: 'Ada', tags: ['vip'], extra: {} }],
    total: 3,
  },
};

describe('示例响应解析', () => {
  it('空文本视为还没填，不算错误', () => {
    expect(parseSample('   ')).toEqual({ ok: true, value: null, error: '' });
    expect(parseSample(null)).toEqual({ ok: true, value: null, error: '' });
  });

  it('非法 JSON 给出可展示的提示', () => {
    const result = parseSample('{code: 0}');
    expect(result.ok).toBe(false);
    expect(result.error).toContain('JSON');
  });

  it('合法 JSON 返回解析后的值', () => {
    expect(parseSample('{"a":1}').value).toEqual({ a: 1 });
  });
});

describe('字段推断', () => {
  const fields = flattenFields(SAMPLE);
  const paths = fields.map((item) => item.path);

  it('数组只展开首个元素，路径用 [0] 定位', () => {
    expect(paths).toContain('data.list[0].id');
    expect(paths).toContain('data.list[0].name');
    // 只有一项，不会出现 [1]
    expect(paths.some((path) => path.includes('[1]'))).toBe(false);
  });

  it('扁平化后面板展示用 [] 表示列表', () => {
    const name = fields.find((item) => item.path === 'data.list[0].name');
    expect(name.label).toBe('data.list[].name');
    expect(name.type).toBe('string');
    expect(name.preview).toBe('Ada');
  });

  it('空对象与数组叶子也作为可引用字段', () => {
    expect(fields.find((item) => item.path === 'data.list[0].extra')?.preview).toBe('Object(0)');
    expect(fields.find((item) => item.path === 'data.list[0].tags[0]')?.preview).toBe('vip');
  });

  it('字段数量受上限约束', () => {
    const wide = {};
    for (let index = 0; index < 200; index += 1) wide[`k${index}`] = index;
    expect(flattenFields(wide, { limit: 10 })).toHaveLength(10);
    expect(flattenFields(wide)).toHaveLength(60);
  });

  it('层级超过上限时停在当前分支', () => {
    const deep = { a: { b: { c: { d: { e: 1 } } } } };
    const list = flattenFields(deep, { maxDepth: 2 });
    expect(list.map((item) => item.path)).toEqual(['a.b']);
  });

  it('非对象示例没有可推断字段', () => {
    expect(flattenFields(null)).toEqual([]);
    expect(flattenFields('text')).toEqual([]);
  });
});

describe('字段引用', () => {
  it('拼接 sources 路径', () => {
    expect(fieldRef('orders', 'data.list[0].id')).toBe('{{ sources.orders.data.list[0].id }}');
    expect(fieldRef('orders', '[0].id')).toBe('{{ sources.orders[0].id }}');
  });

  it('根路径直接引用数据源本身', () => {
    expect(fieldRef('orders', '')).toBe('{{ sources.orders }}');
  });

  it('没有数据源名称时不生成引用', () => {
    expect(fieldRef('', 'data.list')).toBe('');
    expect(fieldRef(undefined, 'data.list')).toBe('');
  });
});

describe('取值路径', () => {
  it('空路径原样返回', () => {
    expect(pickData({ a: 1 }, '')).toEqual({ a: 1 });
    expect(pickData({ a: 1 }, '  ')).toEqual({ a: 1 });
  });

  it('按 a.b[0].c 裁剪到子树', () => {
    expect(pickData(SAMPLE, 'data.list')).toEqual(SAMPLE.data.list);
    expect(pickData(SAMPLE, 'data.list[0].name')).toBe('Ada');
  });

  it('取不到时返回 undefined', () => {
    expect(pickData(SAMPLE, 'data.missing.x')).toBeUndefined();
    expect(pickData(null, 'data')).toBeUndefined();
  });

  it('HTTP 数据源把裁剪结果发布到 sources', async () => {
    const calls = [];
    const ctx = {
      request: async (options) => {
        calls.push(options);
        return { code: 0, data: { list: [1, 2] } };
      },
    };
    const result = await resolveNodeData(
      {
        kind: 'http',
        name: 'orders',
        url: '/api/orders',
        method: 'POST',
        pick: 'data.list',
        params: { page: '2' },
        headers: { Authorization: 'Bearer t' },
      },
      ctx,
      {},
    );
    expect(calls[0]).toEqual({
      url: '/api/orders',
      method: 'POST',
      params: { page: '2' },
      headers: { Authorization: 'Bearer t' },
    });
    expect(result).toEqual({ status: 'success', data: [1, 2] });
  });

  it('未配置取值路径时整包返回', async () => {
    const ctx = { request: async () => ({ code: 0, data: [] }) };
    const result = await resolveNodeData({ kind: 'http', url: '/api' }, ctx, {});
    expect(result.data).toEqual({ code: 0, data: [] });
  });
});

describe('把字段引用写进文本', () => {
  const ref = '{{ sources.orders.data.list[0].name }}';

  it('没有光标信息时追加到末尾', () => {
    expect(insertFieldRef('你好', ref, null)).toEqual({
      text: `你好${ref}`,
      caret: 2 + ref.length,
    });
    expect(insertFieldRef('', ref)).toEqual({ text: ref, caret: ref.length });
  });

  it('在光标处插入，并返回引用之后的落点', () => {
    expect(insertFieldRef('你好，欢迎', ref, { start: 3, end: 3 })).toEqual({
      text: `你好，${ref}欢迎`,
      caret: 3 + ref.length,
    });
  });

  it('有选区时用引用替换选区', () => {
    expect(insertFieldRef('abc', '{{x}}', { start: 1, end: 2 })).toEqual({
      text: 'a{{x}}c',
      caret: 6,
    });
  });

  it('光标越界按追加处理', () => {
    expect(insertFieldRef('abc', '{{x}}', { start: 9, end: 9 })).toEqual({
      text: 'abc{{x}}',
      caret: 8,
    });
    expect(insertFieldRef('abc', '{{x}}', { start: 2, end: 99 }).text).toBe('ab{{x}}');
  });

  it('空引用不改动文本', () => {
    expect(insertFieldRef('abc', '', { start: 1, end: 1 })).toEqual({ text: 'abc', caret: 3 });
  });

  it('用返回的 caret 连续插入时按点击顺序拼接', () => {
    const first = insertFieldRef('问候：', '{{ a }}', null);
    const second = insertFieldRef(first.text, '{{ b }}', { start: first.caret, end: first.caret });
    expect(second.text).toBe('问候：{{ a }}{{ b }}');
  });
});

describe('查询参数与请求头的行式编辑', () => {
  it('对象转成保持顺序的行', () => {
    expect(toKeyValueRows({ page: 1, size: '20' })).toEqual([
      { key: 'page', value: '1' },
      { key: 'size', value: '20' },
    ]);
    expect(toKeyValueRows(null)).toEqual([]);
    expect(toKeyValueRows(['a'])).toEqual([]);
  });

  it('行转对象时跳过空键', () => {
    expect(
      fromKeyValueRows([
        { key: ' page ', value: ' 2 ' },
        { key: '', value: '忽略' },
        { key: 'token', value: undefined },
      ]),
    ).toEqual({ page: ' 2 ', token: '' });
    expect(fromKeyValueRows(null)).toEqual({});
  });

  it('请求头统一成字符串并过滤空键', () => {
    expect(normalizeHeaders({ Authorization: 'Bearer t', '  ': 'x' })).toEqual({
      Authorization: 'Bearer t',
    });
    expect(normalizeHeaders(null)).toEqual({});
  });
});

describe('从数据源示例推断表格列', () => {
  it('数组取首条生成列', () => {
    expect(inferColumns([{ id: 1, name: 'Ada', vip: true }])).toEqual([
      { key: 'id', title: 'id' },
      { key: 'name', title: 'name' },
      { key: 'vip', title: 'vip' },
    ]);
  });

  it('接口常见的列表包装会自动找到行样本', () => {
    expect(inferColumns({ total: 2, list: [{ name: 'Ada' }] })).toEqual([
      { key: 'name', title: 'name' },
    ]);
  });

  it('嵌套字段用点号路径，对象与数组本身不作为列', () => {
    expect(inferColumns([{ user: { city: '杭州' }, tags: ['vip'] }])).toEqual([
      { key: 'user.city', title: 'city' },
    ]);
  });

  it('列数量受上限约束', () => {
    const row = {};
    for (let index = 0; index < 20; index += 1) row[`k${index}`] = index;
    expect(inferColumns([row], { limit: 3 })).toHaveLength(3);
  });

  it('没有可用样本时返回空数组', () => {
    expect(inferColumns(null)).toEqual([]);
    expect(inferColumns('text')).toEqual([]);
    expect(inferColumns([])).toEqual([]);
    expect(inferColumns([{ obj: { a: 1 } }])).toEqual([{ key: 'obj.a', title: 'a' }]);
  });
});

// 数据源集中处理：面板复用同一份配置，相同请求只发一次
describe('收集文档里已命名的数据源', () => {
  const doc = {
    id: 'root',
    type: 'LcPage',
    slots: {
      default: [
        {
          id: 'a',
          type: 'LcText',
          data: { kind: 'http', name: 'orders', url: '/api/orders', pick: 'data.list' },
        },
        {
          id: 'b',
          type: 'LcChart',
          data: { kind: 'http', name: 'orders', url: '/api/orders', pick: 'data.list' },
        },
        { id: 'c', type: 'LcText', data: { kind: 'static', name: 'profile', value: { city: '上海' } } },
        { id: 'd', type: 'LcText', data: { kind: 'static' } },
      ],
    },
  };

  it('按名称聚合，并记录被几个节点使用', () => {
    const list = collectSources(doc);
    expect(list.map((item) => item.name)).toEqual(['orders', 'profile']);
    const orders = list.find((item) => item.name === 'orders');
    expect(orders.count).toBe(2);
    expect(orders.url).toBe('/api/orders');
    expect(orders.pick).toBe('data.list');
  });

  it('可以排除当前节点自身的绑定', () => {
    const list = collectSources(doc, { excludeId: 'a' });
    expect(list.find((item) => item.name === 'orders').count).toBe(1);
  });

  it('没有名称的绑定不进列表，空文档返回空数组', () => {
    expect(collectSources({ id: 'x', type: 'LcPage' }).length).toBe(0);
    expect(collectSources(null)).toEqual([]);
  });
});
