// 导出产物可用性回归：生成的 Vue SFC 必须能被官方编译器接受
// 展示组件骨架里有 v-for / 可选链 / 内联样式对象，靠真实编译校验模板表达式是否合法
import { describe, expect, it } from 'vitest';
import { compileScript, compileTemplate, parse } from 'vue/compiler-sfc';
import { generateVueSFC } from '../codegen';

function makeDoc(children) {
  return {
    id: 'root',
    type: 'LcPage',
    version: 1,
    props: { title: '骨架验证' },
    style: {},
    state: {},
    events: [],
    slots: { default: children },
  };
}

// 覆盖表格（含嵌套 / 数组字段）、三种图表、循环体
const CHILDREN = [
  {
    id: 'table',
    type: 'LcDataTable',
    version: 1,
    props: {
      columns: [
        { key: 'name', title: '名称' },
        { key: 'user.city', title: '城市', align: 'center', width: 120 },
        { key: 'tags[0]', title: '首标签' },
      ],
    },
    style: {},
    events: [],
  },
  { id: 'bar', type: 'LcChart', version: 1, props: { chartType: 'bar' }, style: {}, events: [] },
  { id: 'line', type: 'LcChart', version: 1, props: { chartType: 'line' }, style: {}, events: [] },
  { id: 'pie', type: 'LcChart', version: 1, props: { chartType: 'pie' }, style: {}, events: [] },
  {
    id: 'loop',
    type: 'LcBox',
    version: 1,
    props: {},
    style: {},
    events: [],
    repeat: { list: 'state.rows', itemName: 'item', indexName: 'index' },
    slots: {
      default: [
        {
          id: 'txt',
          type: 'LcText',
          version: 1,
          props: { text: '{{ item.name }}' },
          style: {},
          events: [],
        },
      ],
    },
  },
];

describe('静态 Vue 导出的编译回归', () => {
  it('模板与脚本都能编译通过', () => {
    const sfc = generateVueSFC(makeDoc(CHILDREN), { evaluate: () => [] });
    const { descriptor, errors } = parse(sfc);
    expect(errors).toEqual([]);

    // 骨架变量按类型生成：表格 rows1、柱状 barHeight1、折线 linePointsN
    const script = compileScript(descriptor, { id: 'probe' });
    expect(script.content).toContain('const rows1 = ref([])');
    expect(script.content).toContain('barHeight1');
    expect(script.content).toMatch(/linePoints\d/);

    const template = compileTemplate({
      source: descriptor.template.content,
      filename: 'Page.vue',
      id: 'probe',
    });
    expect(template.errors).toEqual([]);
    expect(template.code).toContain('rows1');
  });
});
