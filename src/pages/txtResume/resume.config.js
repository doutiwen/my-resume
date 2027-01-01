/**
 * 简历内容配置（唯一内容源，修改这个文件即可更新页面）
 *
 * 结构尽量保持简单直观：
 * - work / projects / education 分开填写，顺序随意，构建时会自动按开始时间排序；
 * - 不需要填写 id、type；转换层会自动生成；
 * - 正在进行的经历：end 省略、null 或空字符串即可，时长按 updatedAt 计算；
 * - 能力证据：在 points / results 里写对象 `{ text, capabilities: ['arch'] }` 即可，
 *   capabilities 引用下方 capabilities 里的 id；
 * - 不保留联系方式字段，转换层也不会读取 email / phone / location / links 等字段；
 * - basic.avatar 填 common/img/ 下的文件名，或完整的 http(s) / data URL；
 * - 项目链接 links 写 [{ label, url }] 或直接写 URL 字符串。
 */
export default {
  updatedAt: '2026.12',
  version: '1.0',

  basic: {
    name: '张三',
    title: '高级前端工程师',
    tagline: '把复杂业务拆成能维护的结构，也把数据变成看得懂的画面。',
    avatar: 'avatar.png',
  },

  // 入口的三块量化指标
  metrics: [
    { value: 4.5, decimals: 1, unit: '年', label: '前端开发经验' },
    { value: 12, unit: '个', label: '主导或参与的上线项目' },
    { value: 38, unit: '%', label: '性能优化平均收益' },
  ],

  // 能力维度：id 供 points / results 里的 capabilities 引用
  capabilities: [
    { id: 'arch', name: '架构设计', desc: '分层与模块边界、微前端、插件化' },
    { id: 'perf', name: '性能优化', desc: '首屏指标、渲染帧率、大数据量交互' },
    { id: 'viz', name: '数据可视化', desc: '图表选型、WebGL 渲染、大屏适配' },
    { id: 'eng', name: '工程化', desc: '脚手架、规范、构建与发布链路' },
    { id: 'collab', name: '协作推进', desc: '跨团队协作、技术方案落地' },
  ],

  // 工作经历：points 可以是字符串，也可以是带能力标注的对象
  work: [
    {
      start: '2018.07',
      end: '2019.08',
      title: '初级前端工程师',
      company: '某软件外包公司',
      role: '官网与后台开发',
      points: [
        {
          text: '交付 10+ 企业官网，统一响应式方案，移动端适配工时下降 40%',
          capabilities: ['eng'],
        },
        {
          text: '参与电商后台开发，独立负责商品与订单模块的视图层',
          capabilities: ['eng', 'collab'],
        },
      ],
      stack: ['HTML5', 'CSS3', 'JavaScript', 'jQuery'],
    },
    {
      start: '2019.09',
      end: '2021.06',
      title: '前端开发工程师',
      company: '某 SaaS 创业公司',
      role: '业务模块负责人',
      points: [
        {
          text: '独立完成权限系统，覆盖 6 类角色、40+ 权限点，上线后无越权问题',
          capabilities: ['arch', 'eng'],
        },
        {
          text: '重构看板渲染链路，万级数据帧率从 22fps 提升到 55fps',
          capabilities: ['perf', 'viz'],
        },
        {
          text: '沉淀通用图表组件，被 3 条产品线复用，新看板开发周期缩短约一半',
          capabilities: ['eng', 'viz'],
        },
      ],
      stack: ['Vue2', 'ECharts', 'Webpack', 'Sass'],
    },
    {
      start: '2021.07',
      title: '高级前端工程师',
      company: '某互联网公司',
      role: '核心业务前端负责人',
      points: [
        {
          text: '主导核心业务前端架构升级，首屏 LCP 从 2.8s 降至 1.6s（P75）',
          capabilities: ['arch', 'perf'],
        },
        {
          text: '建立组件库与代码规范，重复开发工时下降约 30%',
          capabilities: ['eng'],
        },
        {
          text: '推动微前端方案落地，支持 4 个团队并行迭代',
          capabilities: ['arch', 'collab'],
        },
        {
          text: '设计接口分层与缓存策略，把高频列表的重复请求减少 60%',
          capabilities: ['arch', 'perf'],
        },
      ],
      stack: ['Vue3', 'TypeScript', 'Vite', 'Element Plus'],
    },
  ],

  // 项目经历：problem / decisions / results 对应「问题 / 关键取舍 / 结果」
  projects: [
    {
      start: '2022.06',
      end: '2022.12',
      title: '前端脚手架平台',
      company: '独立开发',
      role: '单人',
      problem: '团队新建项目靠复制旧仓库，配置散落各处，新人上手要两天。',
      decisions: ['把模板、构建配置、规范拆成可组合的预设', '用交互式问答生成项目结构与依赖'],
      results: [
        {
          text: '新项目初始化从 2 天缩短到 10 分钟',
          capabilities: ['eng', 'arch'],
        },
        '被 5 个业务项目采用',
      ],
      stack: ['Node.js', 'Vite', 'Vue3'],
      links: [{ label: '源码', url: 'https://github.com' }],
    },
    {
      start: '2023.05',
      end: '2023.11',
      title: '低代码表单引擎',
      company: '某 SaaS 创业公司',
      role: '核心开发',
      problem: '业务方提表单需求要排期两周，字段变更还要重新发版。',
      decisions: ['Schema 驱动渲染，字段能力用插件注册', '表达式求值走白名单，避免注入'],
      results: [
        {
          text: '常规表单需求当天可上线',
          capabilities: ['arch', 'eng'],
        },
        '覆盖 80% 的表单场景',
      ],
      stack: ['Vue3', 'TypeScript', 'Pinia'],
    },
    {
      start: '2024.03',
      end: '2024.09',
      title: '工业设备监控大屏',
      company: '某互联网公司',
      role: '前端负责人',
      problem: '客户要在 4K 屏上同时观察 2000+ 设备，原方案用 DOM 图元，交互明显掉帧。',
      decisions: ['WebGL 承载图元渲染，DOM 只保留读数', '数据分片 + 增量更新，避免整屏重绘'],
      results: [
        {
          text: '交互稳定 60fps',
          capabilities: ['perf'],
        },
        {
          text: '首屏从 3.2s 降到 1.1s',
          capabilities: ['viz', 'perf'],
        },
      ],
      stack: ['Vue3', 'Three.js', 'ECharts', 'WebSocket'],
      links: [{ label: '在线演示', url: 'https://example.com' }],
    },
  ],

  // 教育经历：school / major / note 三段式
  education: [
    {
      start: '2014.09',
      end: '2018.06',
      school: '清华大学',
      major: '软件工程 · 本科',
      note: '主修软件开发与系统设计，一等奖学金',
    },
    {
      start: '2018.09',
      end: '2021.06',
      school: '北京大学',
      major: '计算机科学与技术 · 硕士',
      note: '方向为机器学习与数据可视化，ACM 竞赛金牌',
    },
  ],

  // 技能分组：items 里填写技能名、熟练度与使用年限
  skills: [
    {
      group: '语言',
      items: [
        { name: 'JavaScript / TypeScript', level: '精通', years: 6 },
        { name: 'HTML / CSS', level: '精通', years: 6 },
        { name: 'Node.js', level: '熟练', years: 4 },
      ],
    },
    {
      group: '框架',
      items: [
        { name: 'Vue 2 / Vue 3', level: '精通', years: 5 },
        { name: 'React', level: '熟练', years: 3 },
        { name: 'Pinia / Vuex', level: '精通', years: 4 },
      ],
    },
    {
      group: '工程化',
      items: [
        { name: 'Vite / Webpack', level: '熟练', years: 4 },
        { name: 'ESLint / 规范化', level: '熟练', years: 4 },
        { name: 'Docker / CI', level: '了解', years: 2 },
      ],
    },
    {
      group: '可视化',
      items: [
        { name: 'ECharts', level: '熟练', years: 4 },
        { name: 'Three.js / WebGL', level: '熟练', years: 2 },
        { name: 'D3.js', level: '了解', years: 2 },
      ],
    },
  ],
};
