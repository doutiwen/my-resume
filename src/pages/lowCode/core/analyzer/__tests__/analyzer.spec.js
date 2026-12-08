// 静态分析回归：引用抽取、生产/消费识别、上下游遍历
import { describe, expect, it } from 'vitest';
import { analyze, impact, traverse } from '..';
import { collectRefsFromAst, extractExpressions } from '../extract';
import { channelRef, collectNodeRefs } from '../scope';
import { parseExpression } from '../../expression';

function makeDoc(children) {
  return {
    id: 'root',
    type: 'LcPage',
    props: {},
    style: {},
    events: [],
    slots: { default: children },
  };
}

// 一份覆盖四类关系的文档：表单写状态、文本读状态、表格发布数据源、图表读数据源、按钮发消息、实时图订阅消息
function makeDemoDoc() {
  return makeDoc([
    {
      id: 'form1',
      type: 'LcForm',
      props: {},
      style: {},
      events: [
        {
          on: 'submit',
          actions: [{ type: 'setState', payload: { keyword: '{{ event.value }}' } }],
        },
      ],
    },
    {
      id: 'text1',
      type: 'LcText',
      props: { text: '{{ state.keyword }}' },
      style: {},
      events: [],
    },
    {
      id: 'table1',
      type: 'LcDataTable',
      props: {},
      style: {},
      events: [],
      data: { kind: 'http', name: 'sales', url: '/api/sales' },
    },
    {
      id: 'chart1',
      type: 'LcChart',
      props: { title: '{{ sources.sales.total }}' },
      style: {},
      events: [],
    },
    {
      id: 'btn1',
      type: 'LcButton',
      props: {},
      style: {},
      events: [
        {
          on: 'click',
          actions: [{ type: 'emit', payload: { channel: 'page:query', value: '{{ state.keyword }}' } }],
        },
      ],
    },
    {
      id: 'line1',
      type: 'LcRealtimeLine',
      props: {},
      style: {},
      events: [{ on: 'message:page:query', actions: [] }],
    },
  ]);
}

describe('extractExpressions', () => {
  it('提取多个片段并记录位置', () => {
    const items = extractExpressions('前缀 {{ state.a }} 中间 {{ len(state.b) }}');
    expect(items).toHaveLength(2);
    expect(items[0]).toMatchObject({ text: 'state.a' });
    expect(items[0].start).toBe(6);
    expect(items[1].text).toBe('len(state.b)');
  });

  it('解析失败只记录错误，不抛异常', () => {
    const items = extractExpressions('{{ state. }}');
    expect(items[0].error).toBeTruthy();
    expect(items[0].ast).toBeNull();
  });
});

describe('collectRefsFromAst', () => {
  const refsOf = (src) => collectRefsFromAst(parseExpression(src), []);

  it('成员访问取第一级字段作为引用', () => {
    expect(refsOf('sources.sales.total')).toEqual([
      { scope: 'source', key: 'sales', start: 0 },
    ]);
  });

  it('直接引用整张表时用 * 表示', () => {
    expect(refsOf('state').map((item) => item.key)).toEqual(['*']);
    expect(refsOf('state[key]').map((item) => item.key)).toEqual(['*', 'key']);
  });

  it('裸标识符单独标记', () => {
    expect(refsOf('count')).toEqual([{ scope: 'bare', key: 'count', start: 0 }]);
  });

  it('函数实参与运算两侧都会被扫描', () => {
    const refs = refsOf('max(state.a, len(sources.b.list))');
    expect(refs.map((item) => `${item.scope}:${item.key}`)).toEqual(['state:a', 'source:b']);
  });
});

describe('collectNodeRefs', () => {
  it('表单提交写入状态并读取事件载荷', () => {
    const info = collectNodeRefs({
      id: 'f',
      type: 'LcForm',
      props: {},
      events: [{ on: 'submit', actions: [{ type: 'setState', payload: { keyword: '{{ event.value }}' } }] }],
    });
    expect(info.writes).toEqual([
      { ref: 'state:keyword', path: 'events[0].actions[0].payload.keyword', kind: 'state' },
    ]);
    expect(info.reads.map((item) => item.ref)).toEqual(['event:value']);
  });

  it('数据源发布与表达式型数据源读取', () => {
    const published = collectNodeRefs({ id: 't', type: 'X', props: {}, events: [], data: { kind: 'http', name: 'sales', url: '/a' } });
    expect(published.writes.map((item) => item.ref)).toEqual(['source:sales']);

    const derived = collectNodeRefs({ id: 't2', type: 'X', props: {}, events: [], data: { kind: 'expr', name: 'top', expr: 'sources.sales.items' } });
    expect(derived.reads.map((item) => item.ref)).toEqual(['source:sales']);
  });

  it('通道裸名与 page 前缀归一为同一条', () => {
    expect(channelRef('query')).toBe('channel:page:query');
    expect(channelRef('page:query')).toBe('channel:page:query');
    expect(channelRef('container:box1:query')).toBe('channel:container:box1:query');
  });
});

describe('analyze 构图', () => {
  const analysis = analyze(makeDemoDoc());

  it('状态写入方与读取方都落到同一引用上', () => {
    expect(analysis.byRef['state:keyword'].producers).toEqual(['form1']);
    expect(analysis.byRef['state:keyword'].consumers.sort()).toEqual(['btn1', 'text1']);
  });

  it('数据源发布与消费配对', () => {
    expect(analysis.byRef['source:sales'].producers).toEqual(['table1']);
    expect(analysis.byRef['source:sales'].consumers).toEqual(['chart1']);
  });

  it('消息通道的发送方与订阅方配对', () => {
    expect(analysis.byRef['channel:page:query'].producers).toEqual(['btn1']);
    expect(analysis.byRef['channel:page:query'].consumers).toEqual(['line1']);
  });

  it('边不重复，且节点类型可区分', () => {
    const keys = analysis.edges.map((edge) => `${edge.from}->${edge.to}:${edge.kind}`);
    expect(new Set(keys).size).toBe(keys.length);
    const kinds = new Map(analysis.nodes.map((item) => [item.id, item.kind]));
    expect(kinds.get('text1')).toBe('node');
    expect(kinds.get('state:keyword')).toBe('state');
    expect(kinds.get('channel:page:query')).toBe('channel');
  });

  it('没有语法错误时 errors 为空', () => {
    expect(analysis.errors).toEqual([]);
  });
});

describe('traverse 上下游遍历', () => {
  const analysis = analyze(makeDemoDoc());

  it('向上能找到写入该状态的节点', () => {
    const path = traverse(analysis, 'text1', 'up');
    // 第一跳是被读取的状态，第二跳是写它的表单，再往外是表单自己读取的事件载荷
    expect(path[0]).toBe('state:keyword');
    expect(path[1]).toBe('form1');
    expect(path).toContain('event:value');
  });

  it('向下能找到受该状态影响的节点，并级联穿过通道', () => {
    const affected = traverse(analysis, 'form1', 'down').sort();
    expect(affected).toContain('state:keyword');
    expect(affected).toContain('text1');
    expect(affected).toContain('btn1');
    // 按钮发出消息后，订阅方也属于受影响范围
    expect(affected).toContain('channel:page:query');
    expect(affected).toContain('line1');
  });

  it('impact 只返回文档节点', () => {
    expect(impact(analysis, 'form1').sort()).toEqual(['btn1', 'line1', 'text1']);
  });
});

describe('analyze 错误与可疑写法', () => {
  it('收集表达式语法错误并带上节点与字段路径', () => {
    const analysis = analyze(
      makeDoc([{ id: 'bad', type: 'LcText', props: { text: '{{ state. }}' }, style: {}, events: [] }]),
    );
    expect(analysis.errors).toHaveLength(1);
    expect(analysis.errors[0].nodeId).toBe('bad');
    expect(analysis.errors[0].path).toBe('props.text');
  });

  it('裸标识符进入独立节点，便于后续提示', () => {
    const analysis = analyze(
      makeDoc([{ id: 'n1', type: 'LcText', props: { text: '{{ count }}' }, style: {}, events: [] }]),
    );
    expect(analysis.nodes.some((item) => item.id === 'bare:count' && item.kind === 'bare')).toBe(true);
  });
});
