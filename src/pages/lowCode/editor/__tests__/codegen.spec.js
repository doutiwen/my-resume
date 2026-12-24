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

  it('HTTP 数据源把取值路径带进导出运行时，示例响应只留在编辑器', () => {
    const withSource = generateRunnableHtml({
      id: 'root',
      type: 'LcPage',
      props: {},
      style: {},
      events: [],
      slots: {
        default: [
          {
            id: 'txt',
            type: 'LcText',
            props: { text: '{{ sources.orders[0].id }}' },
            style: {},
            events: [],
            data: {
              kind: 'http',
              name: 'orders',
              url: '/api/orders',
              method: 'GET',
              pick: 'data.list',
              params: { page: '2' },
              headers: { Authorization: 'Bearer t' },
              sample: '{"data":{"list":[{"id":1}]}}',
            },
          },
        ],
      },
    });
    expect(withSource).toContain('"pick":"data.list"');
    expect(withSource).toContain('pickPath');
    // 查询参数与请求头随绑定导出，运行时按同一规则拼到请求上
    expect(withSource).toContain('"params":{"page":"2"}');
    expect(withSource).toContain('"headers":{"Authorization":"Bearer t"}');
    expect(withSource).toContain('applyQuery');
    expect(withSource).not.toContain('"sample"');
  });

  it('未配置查询参数与请求头时不写进导出包', () => {    const plain = generateRunnableHtml({
      id: 'root',
      type: 'LcPage',
      props: {},
      style: {},
      events: [],
      slots: {
        default: [
          {
            id: 'txt',
            type: 'LcText',
            props: { text: 'hi' },
            style: {},
            events: [],
            data: { kind: 'http', name: 'orders', url: '/api/orders' },
          },
        ],
      },
    });
    expect(plain).toContain('"params":null');
    expect(plain).toContain('"headers":null');
  });

  it('相同的 HTTP 数据源在导出页只请求一次', () => {
    expect(html).toContain('var groups = {}');
    expect(html).toContain('group.members');
    // 同一份响应按各节点的取值路径分别裁剪
    expect(html).toContain('pickPath(data, binding.pick)');
  });

  it('内联表达式内核，导出页支持算术与函数', () => {
    expect(html).toContain('function evaluate');
    expect(html).toContain('function resolveTemplate');
    expect(html).toContain('FUNCTIONS');
    // 内联后不应残留 ESM 导出语法
    expect(html).not.toContain('export function');
  });

  it('作用域里 data 指本节点数据，与外层循环变量共存', () => {
    // 与编辑器一致：父级作用域先铺开，本节点 data 覆盖同名键
    expect(html).toContain('mergeScope(parentScope, { data: node.__data || null');
  });

  it('导出脚本语法合法，浏览器可直接执行', () => {
    const script = html.slice(html.indexOf('<script>') + 8, html.indexOf('</script>'));
    expect(() => new Function(script)).not.toThrow();
  });

  it('导出页宽度跟随文档根节点，宽看板不被固定值裁掉', () => {
    // 默认（根节点没设宽度）仍是 880 的阅读宽度
    expect(html).toContain('#lc-root{width:880px');

    // 数字宽度按 px 输出，并给窄窗口留横向滚动
    const wide = generateRunnableHtml({ ...doc, style: { ...doc.style, width: 1200 } });
    expect(wide).toContain('#lc-root{width:1200px');
    expect(wide).toContain('overflow-x:auto');

    // 百分比 / vw 这类字符串原样透传
    const fluid = generateRunnableHtml({ ...doc, style: { ...doc.style, width: '100%' } });
    expect(fluid).toContain('#lc-root{width:100%');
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

// 多页容器：可运行 HTML 支持切换，静态 Vue 只保留当前页
const pagesDoc = {
  id: 'root',
  type: 'LcPage',
  version: 1,
  props: { title: '多页测试' },
  style: {},
  events: [],
  slots: {
    default: [
      {
        id: 'pages',
        type: 'LcPages',
        version: 1,
        props: {
          pages: [
            { key: 'page1', title: '首页' },
            { key: 'page2', title: '关于' },
          ],
          activeKey: 'page1',
          showNav: true,
        },
        style: {},
        events: [],
        slots: {
          page1: [
            { id: 'p1', type: 'LcText', version: 1, props: { text: '首页内容' }, style: {}, events: [] },
          ],
          page2: [
            { id: 'p2', type: 'LcText', version: 1, props: { text: '关于页内容' }, style: {}, events: [] },
          ],
        },
      },
    ],
  },
};

describe('多页容器的导出', () => {
  it('可运行 HTML 带页面导航与切换逻辑', () => {
    const html = generateRunnableHtml(pagesDoc);
    expect(html).toContain("node.type === 'LcPages'");
    expect(html).toContain('lc-pages-nav');
    expect(html).toContain('activeKey');
  });

  it('静态 Vue 导出只保留当前页面', () => {
    const sfc = generateVueSFC(pagesDoc);
    expect(sfc).toContain('<div class="lc-pages"');
    expect(sfc).toContain('首页内容');
    expect(sfc).not.toContain('关于页内容');
  });

  it('切换页面动作在导出运行时生效', () => {
    const doc = JSON.parse(JSON.stringify(pagesDoc));
    doc.slots.default.push({
      id: 'next',
      type: 'LcButton',
      version: 1,
      props: { text: '去关于页' },
      style: {},
      events: [
        {
          on: 'click',
          actions: [{ type: 'switchPage', target: 'pages', payload: { page: 'page2' } }],
        },
      ],
    });
    const html = generateRunnableHtml(doc);
    expect(html).toContain("op.type === 'switchPage'");
    expect(html).toContain('"page":"page2"');
  });
});

// 表单：运行时可提交，静态导出保留外观
const formDoc = {
  id: 'root',
  type: 'LcPage',
  version: 1,
  props: { title: '表单测试' },
  style: {},
  events: [],
  slots: {
    default: [
      {
        id: 'form',
        type: 'LcForm',
        version: 1,
        props: {
          submitText: '提交报名',
          submitUrl: '/api/form',
          method: 'POST',
          successText: '提交成功',
        },
        style: {},
        events: [],
        slots: {
          default: [
            {
              id: 'field-name',
              type: 'LcFormItem',
              version: 1,
              props: {
                label: '姓名',
                name: 'name',
                required: true,
                control: 'input',
                placeholder: '怎么称呼你',
              },
              style: {},
              events: [],
            },
            {
              id: 'field-role',
              type: 'LcFormItem',
              version: 1,
              props: {
                label: '角色',
                name: 'role',
                control: 'select',
                options: [{ label: '产品', value: 'pm' }],
              },
              style: {},
              events: [],
            },
          ],
        },
      },
    ],
  },
};

describe('表单的导出', () => {
  it('可运行 HTML 带字段、校验与提交逻辑', () => {
    const html = generateRunnableHtml(formDoc);
    expect(html).toContain("node.type === 'LcForm'");
    expect(html).toContain('submitForm');
    expect(html).toContain('data-field');
    expect(html).toContain('提交报名');
  });

  it('静态 Vue 导出保留表单外观', () => {
    const sfc = generateVueSFC(formDoc);
    expect(sfc).toContain('<form class="lc-form"');
    expect(sfc).toContain('class="lc-form-item"');
    expect(sfc).toContain('name="name"');
    expect(sfc).toContain('提交报名');
  });
});

// 弹层：运行时按 visible 决定渲染，关闭走 close 事件 + setProps
function makeDialogDoc(visible) {
  return {
    id: 'root',
    type: 'LcPage',
    version: 1,
    props: {},
    style: {},
    events: [],
    slots: {
      default: [
        {
          id: 'dialog',
          type: 'LcDialog',
          version: 1,
          props: { visible, title: '确认信息', width: 400, maskClosable: true, showClose: true },
          style: { padding: 20, radius: 12 },
          events: [
            {
              on: 'close',
              actions: [{ type: 'setProps', target: 'dialog', payload: { visible: false } }],
            },
          ],
          slots: {
            default: [
              {
                id: 'dt',
                type: 'LcText',
                version: 1,
                props: { text: '弹层内容' },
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

describe('弹层的导出', () => {
  it('打开时导出浮层、关闭按钮与 close 事件', () => {
    const html = generateRunnableHtml(makeDialogDoc(true));
    expect(html).toContain("'lc-dialog-mask'");
    expect(html).toContain("'lc-dialog-close'");
    expect(html).toContain("runEvent(node, 'close', null)");
    expect(html).toContain('"maskClosable":true');
    expect(html).toContain('"width":400');
  });

  it('默认关闭时数据为 false，运行时走注释分支', () => {
    const html = generateRunnableHtml(makeDialogDoc(false));
    expect(html).toContain('"visible":false');
    expect(html).toContain("'弹层：'");
    expect(html).toContain('dialogProps.visible !== true');
  });

  it('静态 Vue 导出按展开输出弹层内容', () => {
    const sfc = generateVueSFC(makeDialogDoc(true));
    expect(sfc).toContain('class="lc-dialog"');
    expect(sfc).toContain('lc-dialog-title');
    expect(sfc).toContain('弹层内容');
  });
});

// 展示组件：表格 / 图表 / JSON 视图 / 标签页都要进导出产物
const displayDoc = {
  id: 'root',
  type: 'LcPage',
  version: 1,
  props: {},
  style: {},
  events: [],
  slots: {
    default: [
      {
        id: 'table',
        type: 'LcDataTable',
        version: 1,
        props: {
          columns: [
            { key: 'name', title: '名称' },
            { key: 'user.city', title: '城市', align: 'center', width: 120 },
          ],
          pageSize: 2,
          zebra: true,
          bordered: true,
        },
        style: {},
        events: [],
        data: {
          kind: 'static',
          name: 'rows',
          value: [{ name: 'A', user: { city: '上海' } }],
        },
      },
      {
        id: 'chart',
        type: 'LcChart',
        version: 1,
        props: { chartType: 'bar', showValue: true, showLegend: true },
        style: {},
        events: [],
        data: { kind: 'static', name: 'sales', value: [{ label: '一月', value: 12 }] },
      },
      {
        id: 'json',
        type: 'LcJsonView',
        version: 1,
        props: { theme: 'dark', defaultDepth: 1, showCopy: true },
        style: {},
        events: [],
        data: { kind: 'static', name: 'detail', value: { id: 1, city: '上海' } },
      },
      {
        id: 'tabs',
        type: 'LcTabs',
        version: 1,
        props: {
          tabs: [
            { key: 'tab1', title: '第一页' },
            { key: 'tab2', title: '第二页' },
          ],
          activeKey: 'tab1',
          type: 'line',
        },
        style: {},
        events: [],
        slots: {
          tab1: [{ id: 't1', type: 'LcText', version: 1, props: { text: '第一页内容' }, style: {}, events: [] }],
          tab2: [{ id: 't2', type: 'LcText', version: 1, props: { text: '第二页内容' }, style: {}, events: [] }],
        },
      },
    ],
  },
};

describe('展示组件的导出', () => {
  const html = generateRunnableHtml(displayDoc);

  it('可运行 HTML 覆盖四类展示组件的运行时分支', () => {
    expect(html).toContain('buildDataTable');
    expect(html).toContain('buildChart');
    expect(html).toContain('buildJsonView');
    expect(html).toContain('buildTabs');
    expect(html).toContain("node.type === 'LcDataTable'");
    expect(html).toContain("node.type === 'LcChart'");
    expect(html).toContain("node.type === 'LcJsonView'");
    expect(html).toContain("node.type === 'LcTabs'");
  });

  it('表格带列配置、分页与交互状态容器', () => {
    expect(html).toContain("'lc-data-table__pager'");
    expect(html).toContain("'lc-data-table__empty'");
    // 单元格支持 a.b / a[0].b 取值，复用取值路径实现
    expect(html).toContain('function cellText');
    // 列配置随文档导出
    expect(html).toContain('"columns":[{"key":"name","title":"名称"}');
    expect(html).toContain('"pageSize":2');
  });

  it('图表、JSON 视图与标签页都带导出样式钩子', () => {
    expect(html).toContain("'lc-chart__svg'");
    expect(html).toContain("'lc-chart__legend'");
    expect(html).toContain("'lc-json-view__row'");
    expect(html).toContain("'lc-tabs__tab'");
    expect(html).toContain('row-click');
    expect(html).toContain('tab-change');
    expect(html).toContain('point-click');
  });

  it('静态 Vue 导出保留列头、占位与当前标签', () => {
    const sfc = generateVueSFC(displayDoc);
    expect(sfc).toContain('class="lc-data-table"');
    expect(sfc).toContain('<th>名称</th>');
    // 列宽与对齐仍然带出去
    expect(sfc).toContain('城市</th>');
    expect(sfc).toContain('width:120px;text-align:center');
    expect(sfc).toContain('lc-chart__empty');
    expect(sfc).toContain('lc-json-view is-dark');
    expect(sfc).toContain('lc-tabs__tab is-active');
    expect(sfc).toContain('第一页内容');
    // 静态导出只保留当前标签
    expect(sfc).not.toContain('第二页内容');
    // 结构与同位样式都要带上
    expect(sfc).toContain('.lc-data-table {');
    expect(sfc).toContain('.lc-tabs__nav {');
  });

  it('表格导出为可接数据的骨架', () => {
    const sfc = generateVueSFC(displayDoc);
    // 行由 rows1 驱动，嵌套字段走可选链
    expect(sfc).toContain('v-for="(row, rowIndex) in rows1"');
    expect(sfc).toContain('{{ row?.user?.city }}');
    expect(sfc).toContain('const rows1 = ref([])');
    expect(sfc).toContain("import { ref, computed } from 'vue';");
  });

  it('图表导出为带换算函数的骨架', () => {
    const barSfc = generateVueSFC(displayDoc);
    expect(barSfc).toContain('const series1 = ref([])');
    expect(barSfc).toContain('barHeight1');
    expect(barSfc).toContain('class="lc-chart__bars"');

    const lineDoc = {
      id: 'root',
      type: 'LcPage',
      version: 1,
      props: {},
      style: {},
      events: [],
      slots: {
        default: [
          {
            id: 'line',
            type: 'LcChart',
            version: 1,
            props: { chartType: 'line' },
            style: {},
            events: [],
          },
        ],
      },
    };
    const lineSfc = generateVueSFC(lineDoc);
    expect(lineSfc).toContain('const series1 = ref([])');
    expect(lineSfc).toContain('<polyline :points="linePoints1"');
    expect(lineSfc).toContain('const linePoints1 = computed(');

    // 饼图需要弧线几何，骨架只给数据入口
    const pieSfc = generateVueSFC({
      ...lineDoc,
      slots: {
        default: [{ ...lineDoc.slots.default[0], id: 'pie', props: { chartType: 'pie' } }],
      },
    });
    expect(pieSfc).toContain('饼图骨架');
    expect(pieSfc).not.toContain('const series1 = ref([])');
  });
});

// 图片与实时折线：图片有地址兜底，实时折线带轮询与通道推送
const mediaDoc = {
  id: 'root',
  type: 'LcPage',
  version: 1,
  props: {},
  style: {},
  events: [],
  slots: {
    default: [
      {
        id: 'img',
        type: 'LcImage',
        version: 1,
        props: { src: '{{ data.cover }}', alt: '封面', fit: 'contain' },
        style: {},
        events: [],
        data: { kind: 'static', value: { cover: 'https://example.com/cover.png' } },
      },
      {
        id: 'blank',
        type: 'LcImage',
        version: 1,
        props: { src: '', alt: '' },
        style: {},
        events: [],
      },
      {
        id: 'rt',
        type: 'LcRealtimeLine',
        version: 1,
        props: {
          windowSize: 5,
          interval: 1000,
          url: '/api/metric',
          channel: 'page:metric',
          valueField: 'value',
        },
        style: {},
        events: [],
        data: { kind: 'static', value: [{ value: 1 }, { value: 2 }] },
      },
    ],
  },
};

describe('图片与实时折线的导出', () => {
  const html = generateRunnableHtml(mediaDoc);

  it('可运行 HTML 覆盖图片与实时折线', () => {
    expect(html).toContain('buildImage');
    expect(html).toContain('buildRealtimeLine');
    expect(html).toContain("node.type === 'LcImage'");
    expect(html).toContain("node.type === 'LcRealtimeLine'");
    expect(html).toContain("'lc-image__placeholder'");
    expect(html).toContain("'lc-realtime-line__line'");
  });

  it('图片失败兜底，实时折线带轮询与通道推送', () => {
    expect(html).toContain('图片加载失败');
    expect(html).toContain('setInterval');
    expect(html).toContain('pushRealtime');
    // 通道推送按消息作用域匹配组件自己的 props.channel
    expect(html).toContain('node.props && node.props.channel');
  });

  it('静态 Vue 导出：静态地址直接输出，单个插值转成属性绑定', () => {
    const sfc = generateVueSFC(mediaDoc);
    expect(sfc).toContain('class="lc-image"');
    expect(sfc).toContain(':src="data.cover"');
    expect(sfc).toContain('未设置图片地址');
    expect(sfc).toContain('lc-realtime-line__empty');
    expect(sfc).toContain('.lc-image__img {');
  });
});

// 表单提交：请求头 + 重绘后的输入保留
const formHeadersDoc = {
  id: 'root',
  type: 'LcPage',
  version: 1,
  props: {},
  style: {},
  events: [],
  state: { token: 'abc' },
  slots: {
    default: [
      {
        id: 'form',
        type: 'LcForm',
        version: 1,
        props: {
          submitUrl: '/api/form',
          method: 'POST',
          headers: { Authorization: 'Bearer {{ state.token }}' },
        },
        style: {},
        events: [],
        slots: { default: [] },
      },
    ],
  },
};

describe('表单提交的请求头与输入保留', () => {
  const html = generateRunnableHtml(formHeadersDoc);

  it('提交时带上请求头，值支持插值', () => {
    expect(html).toContain('"headers":{"Authorization":"Bearer {{ state.token }}"}');
    expect(html).toContain('resolveObject(props.headers');
    expect(html).toContain("'Content-Type': 'application/json'");
  });

  it('整页重绘前后搬运表单输入', () => {
    expect(html).toContain('captureFormValues');
    expect(html).toContain('restoreFormValues');
    expect(html).toContain("formEl.setAttribute('data-node-id', node.id)");
  });
});
