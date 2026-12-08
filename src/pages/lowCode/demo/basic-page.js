// 阶段 1 验证用文档：两层容器 + 三个叶子节点
export default {
  id: 'root',
  type: 'LcPage',
  version: 1,
  props: { title: '低代码内核验证' },
  style: { padding: 24, background: '#ffffff', radius: 12 },
  events: [],
  // 页面级共享状态：任何节点都可用 {{ state.xxx }} 读取
  state: { greeting: '来自页面状态' },
  slots: {
    default: [
      {
        id: 'box1',
        type: 'LcBox',
        version: 1,
        props: {},
        style: { padding: 20, background: '#f7f8fa', radius: 10 },
        events: [],
        slots: {
          default: [
            {
              id: 't1',
              type: 'LcText',
              version: 1,
              props: { text: '改一个属性，只会更新一个节点' },
              style: { fontSize: 20, fontWeight: 700 },
              events: [],
            },
            {
              id: 't2',
              type: 'LcText',
              version: 1,
              props: { text: '同一容器里的第二个节点，用来验证互不影响' },
              style: { fontSize: 14, color: '#57606a' },
              events: [
                {
                  // 容器作用域消息：只有 box1 子树内的节点能收到
                  on: 'message:container:box1:ping',
                  actions: [
                    { type: 'setProps', payload: { text: '容器消息已到达 box1' } },
                  ],
                },
              ],
            },
            {
              id: 'b1',
              type: 'LcButton',
              version: 1,
              props: { text: '点我改写 t1 的文本', variant: 'primary' },
              style: {},
              events: [
                {
                  on: 'click',
                  actions: [
                    { type: 'setProps', target: 't1', payload: { text: '按钮通过动作改写了 t1' } },
                    // 向 box1 子树发一条消息
                    { type: 'emit', payload: { channel: 'container:box1:ping' } },
                  ],
                },
              ],
            },
          ],
        },
      },
      {
        id: 'box2',
        type: 'LcBox',
        version: 1,
        props: {},
        style: { padding: 16, background: '#f0f6ff', radius: 10 },
        events: [],
        slots: {
          default: [
            {
              id: 't3',
              type: 'LcText',
              version: 1,
              props: { text: '第二个容器：与上面的节点完全隔离' },
              style: { fontSize: 14, color: '#1a4d8f' },
              events: [],
            },
            {
              // 表达式 + 静态数据源示例：预览态会渲染为具体值
              id: 't4',
              type: 'LcText',
              version: 1,
              props: { text: '表达式示例：{{ data.title }}' },
              style: { fontSize: 14, color: '#1a4d8f' },
              events: [],
              data: { kind: 'static', value: { title: '来自静态数据源' } },
            },
            {
              // 页面状态示例：兄弟节点写入状态后可立即反映
              id: 't5',
              type: 'LcText',
              version: 1,
              props: { text: '页面状态：{{ state.greeting }}' },
              style: { fontSize: 14, color: '#1a4d8f' },
              events: [
                {
                  // 反向验证：box2 不在 box1 子树内，这条消息不应被触发
                  on: 'message:container:box1:ping',
                  actions: [
                    { type: 'setProps', payload: { text: '异常：box2 收到了 box1 的消息' } },
                  ],
                },
              ],
            },
          ],
        },
      },
      {
        id: 'box3',
        type: 'LcBox',
        version: 1,
        props: {},
        style: { padding: 16, background: '#f6fbf7', radius: 10 },
        events: [],
        slots: {
          default: [
            {
              id: 't6',
              type: 'LcText',
              version: 1,
              props: { text: '循环 + 条件：一份配置渲染整列，超额的再单独标记' },
              style: { fontSize: 14, color: '#1a7f37' },
              events: [],
            },
            {
              // 节点级循环：list 是表达式，data 是它自己的静态数据源
              id: 'rows',
              type: 'LcBox',
              version: 1,
              props: {},
              style: { padding: 10, background: '#ffffff', radius: 8 },
              events: [],
              data: {
                kind: 'static',
                name: 'orders',
                value: [
                  { id: 'A-1001', name: '订单 A', amount: 1280 },
                  { id: 'A-1002', name: '订单 B', amount: 860 },
                ],
              },
              repeat: { list: 'data', itemName: 'row', indexName: 'i', keyField: 'id' },
              slots: {
                default: [
                  {
                    id: 'rowText',
                    type: 'LcText',
                    version: 1,
                    props: { text: '{{ row.name }} · 金额 {{ row.amount }}' },
                    style: { fontSize: 14, color: '#1f2328' },
                    events: [],
                  },
                  {
                    // 条件容器：row 来自外层循环，条件成立才渲染内部节点
                    id: 'rowFlag',
                    type: 'LcIf',
                    version: 1,
                    props: { when: 'row.amount > 1000' },
                    style: {},
                    events: [],
                    slots: {
                      default: [
                        {
                          id: 'rowFlagText',
                          type: 'LcText',
                          version: 1,
                          props: { text: '大额订单：{{ row.id }} 已标记' },
                          style: { fontSize: 12, color: '#b45309' },
                          events: [],
                        },
                      ],
                    },
                  },
                ],
              },
            },
          ],
        },
      },
    ],
  },
};
