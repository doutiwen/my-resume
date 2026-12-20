// 首页信息卡 / 项目目录 / 技术档案共用的 DEMO 元数据。
// planets.js 只负责 3D 视觉与轨道；这里只放“给人看”的项目信息。
// key 与 planets.js 的 id 对应；路由仍由 planets.js 的 page.path 提供，避免两份来源。
export const PROJECTS = {
  mercury: {
    title: '低代码工作台',
    kind: '编辑器',
    desc: '拖拽搭页、数据驱动渲染与零依赖导出',
    tags: ['Vue 3', 'JSON DSL', '代码生成'],
    metrics: ['零依赖导出', '节点级订阅', '命令式历史'],
  },
  venus: {
    title: '文字简历',
    kind: '简历',
    desc: '编辑式排版与纵深时间轴，一稿两投',
    tags: ['Vue 3', 'Three.js', '打印适配'],
    metrics: ['屏幕 / 打印双视图', '能力证据链', '减少动效降级'],
  },
  earth: {
    title: '3D 程序化城市',
    kind: '3D 渲染',
    desc: '零模型、零贴图的程序化城市与低空物流规划',
    tags: ['Three.js', 'WebGPU', 'Worker'],
    metrics: ['37 项 3D 单测', '~150 万三角形', '生成 110–305ms'],
  },
  mars: {
    title: '数据中心大屏',
    kind: '数据大屏',
    desc: '单屏六类信息的运维监控大屏，支持 24h 回放',
    tags: ['Vue 3', 'Pinia', 'Three.js'],
    metrics: ['单一数据源', '24h 回放', '明暗双主题'],
  },
  jupiter: {
    title: '用地选址合规预检',
    kind: 'WebGIS',
    desc: '叠加现状地类与“三区三线”，浏览器本地完成占压统计、双方案比选与核查出图',
    tags: ['OpenLayers', 'Cesium', 'Worker'],
    metrics: ['5 类专题数据', '智能避让', '580 项单测'],
  },
  uranus: {
    title: '坦克大战',
    kind: '游戏',
    desc: 'ECS + WebGPU 的斜视角 3D 竞技场',
    tags: ['ECS', 'WebGPU', 'A* AI'],
    metrics: ['31 项单测', '三档难度', '关卡编排'],
  },
  neptune: {
    title: '脚手架配置台',
    kind: '工程工具',
    desc: '规则驱动的工程结构推导与 ZIP 导出',
    tags: ['规则引擎', '零依赖 ZIP', '差异对比'],
    metrics: ['20 个选项', '文件级 diff', '浏览器内合成'],
  },
};

export function getProject(planetId) {
  return PROJECTS[planetId] ?? null;
}
