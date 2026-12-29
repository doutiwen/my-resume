/**
 * 简历唯一数据源
 *
 * 屏幕视图（index.vue）与打印视图（ResumePrint.vue）都从这里取数，
 * 组件内不允许出现文案字面量，改内容只改这一个文件。
 *
 * 时间统一用 `YYYY.MM` 字符串：可直接展示、可排序，`end: null` 表示至今。
 */
import avatarPic from '../img/avatar.png';

export const resume = {
  meta: {
    updatedAt: '2026.12',
    version: '1.0',
  },

  basic: {
    name: '张三',
    title: '高级前端工程师',
    tagline: '把复杂业务拆成能维护的结构，也把数据变成看得懂的画面。',
    location: '北京 · 朝阳',
    email: 'zhangsan@email.com',
    phone: '138-0000-0000',
    avatar: avatarPic,
    links: [
      { label: 'GitHub', url: 'https://github.com' },
      { label: '个人博客', url: 'https://example.com' },
    ],
  },

  // 首屏三条量化事实：不依赖 3D 也要能读
  summary: [
    { value: 4.5, decimals: 1, unit: '年', label: '前端开发经验' },
    { value: 12, unit: '个', label: '主导或参与的上线项目' },
    { value: 38, unit: '%', label: '性能优化平均收益' },
  ],

  // 能力维度：证据不单独维护，由经历条目里的 capabilities 标注汇总
  capabilities: [
    { id: 'arch', name: '架构设计', desc: '分层与模块边界、微前端、插件化' },
    { id: 'perf', name: '性能优化', desc: '首屏指标、渲染帧率、大数据量交互' },
    { id: 'viz', name: '数据可视化', desc: '图表选型、WebGL 渲染、大屏适配' },
    { id: 'eng', name: '工程化', desc: '脚手架、规范、构建与发布链路' },
    { id: 'collab', name: '协作推进', desc: '跨团队协作、技术方案落地' },
  ],

  timeline: [
    {
      id: 'work-2018',
      type: 'work',
      start: '2018.07',
      end: '2019.08',
      title: '初级前端工程师',
      org: '某软件外包公司',
      role: '官网与后台开发',
      bullets: [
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
      links: [],
    },
    {
      id: 'work-2019',
      type: 'work',
      start: '2019.09',
      end: '2021.06',
      title: '前端开发工程师',
      org: '某 SaaS 创业公司',
      role: '业务模块负责人',
      bullets: [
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
      links: [],
    },
    {
      id: 'work-2021',
      type: 'work',
      start: '2021.07',
      end: null,
      title: '高级前端工程师',
      org: '某互联网公司',
      role: '核心业务前端负责人',
      bullets: [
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
      links: [],
    },
    {
      id: 'proj-2022',
      type: 'project',
      start: '2022.06',
      end: '2022.12',
      title: '前端脚手架平台',
      org: '独立开发',
      role: '单人',
      problem: '团队新建项目靠复制旧仓库，配置散落各处，新人上手要两天。',
      decisions: [
        '把模板、构建配置、规范拆成可组合的预设',
        '用交互式问答生成项目结构与依赖',
      ],
      results: ['新项目初始化从 2 天缩短到 10 分钟', '被 5 个业务项目采用'],
      bullets: [
        {
          text: '统一 5 个项目的构建与规范配置，初始化耗时从 2 天降到 10 分钟',
          capabilities: ['eng', 'arch'],
        },
      ],
      stack: ['Node.js', 'Vite', 'Vue3'],
      links: [{ label: '源码', url: 'https://github.com' }],
    },
    {
      id: 'proj-2023',
      type: 'project',
      start: '2023.05',
      end: '2023.11',
      title: '低代码表单引擎',
      org: '某 SaaS 创业公司',
      role: '核心开发',
      problem: '业务方提表单需求要排期两周，字段变更还要重新发版。',
      decisions: ['Schema 驱动渲染，字段能力用插件注册', '表达式求值走白名单，避免注入'],
      results: ['常规表单需求当天可上线', '覆盖 80% 的表单场景'],
      bullets: [
        {
          text: 'Schema 驱动表单引擎上线，覆盖 80% 场景，常规需求当天可上线',
          capabilities: ['arch', 'eng'],
        },
      ],
      stack: ['Vue3', 'TypeScript', 'Pinia'],
      links: [],
    },
    {
      id: 'proj-2024',
      type: 'project',
      start: '2024.03',
      end: '2024.09',
      title: '工业设备监控大屏',
      org: '某互联网公司',
      role: '前端负责人',
      problem: '客户要在 4K 屏上同时观察 2000+ 设备，原方案用 DOM 图元，交互明显掉帧。',
      decisions: ['WebGL 承载图元渲染，DOM 只保留读数', '数据分片 + 增量更新，避免整屏重绘'],
      results: ['交互稳定 60fps', '首屏从 3.2s 降到 1.1s'],
      bullets: [
        {
          text: '2000+ 设备图元改用 WebGL 渲染，交互稳定 60fps，首屏 3.2s→1.1s',
          capabilities: ['viz', 'perf'],
        },
      ],
      stack: ['Vue3', 'Three.js', 'ECharts', 'WebSocket'],
      links: [{ label: '在线演示', url: 'https://example.com' }],
    },
    {
      id: 'edu-2014',
      type: 'edu',
      start: '2014.09',
      end: '2018.06',
      title: '软件工程 · 本科',
      org: '清华大学',
      role: '',
      bullets: [{ text: '主修软件开发与系统设计，一等奖学金', capabilities: [] }],
      stack: [],
      links: [],
    },
    {
      id: 'edu-2018',
      type: 'edu',
      start: '2018.09',
      end: '2021.06',
      title: '计算机科学与技术 · 硕士',
      org: '北京大学',
      role: '',
      bullets: [{ text: '方向为机器学习与数据可视化，ACM 竞赛金牌', capabilities: [] }],
      stack: [],
      links: [],
    },
  ],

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

// ---------- 派生数据 ----------

// 把 `YYYY.MM` 转成可比较的连续数值（单位：年）
export const periodNumber = (period) => {
  const [year, month] = period.split('.').map(Number);
  return year + (month - 1) / 12;
};

export const formatPeriod = (item) => `${item.start} — ${item.end ?? '至今'}`;

// 在岗时长：按「X 年 Y 个月」表述，进行中的条目算到数据更新时间。
// 入参既可以是 "2019.09" 这种字符串，也可以直接是小数年份
const toYearValue = (value) => (typeof value === 'number' ? value : periodNumber(value));

export const formatDuration = (start, end) => {
  const months = Math.max(1, Math.round((toYearValue(end) - toYearValue(start)) * 12));
  const years = Math.floor(months / 12);
  const rest = months % 12;
  if (!years) return `${rest} 个月`;
  return rest ? `${years} 年 ${rest} 个月` : `${years} 年`;
};

export const formatRange = (start, end) => `${start} — ${end ?? '至今'}`;

// 按时间正序（3D 时间轴用）与倒序（屏幕列表用）各导出一份
export const timelineAsc = [...resume.timeline].sort(
  (a, b) => periodNumber(a.start) - periodNumber(b.start),
);

export const timelineDesc = [...timelineAsc].reverse();

export const workTimeline = timelineAsc.filter((item) => item.type === 'work');

// 能力 → 证据：遍历所有条目的 capabilities 标注，避免维护两份数据
export const capabilityEvidence = resume.capabilities.reduce((map, capability) => {
  map[capability.id] = [];
  timelineAsc.forEach((entry) => {
    entry.bullets.forEach((bullet) => {
      if (bullet.capabilities?.includes(capability.id)) {
        map[capability.id].push({ entry, text: bullet.text });
      }
    });
  });
  return map;
}, {});

// 3D 时间轴只取有实际时间跨度的条目
export const timelineSpan = timelineAsc.reduce(
  (range, item) => ({
    from: Math.min(range.from, periodNumber(item.start)),
    to: Math.max(range.to, periodNumber(item.end ?? resume.meta.updatedAt)),
  }),
  { from: Infinity, to: -Infinity },
);
