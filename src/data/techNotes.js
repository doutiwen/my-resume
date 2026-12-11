// 全局技术档案：首页与 7 个演示各一条。
// 只写整体思路、技术亮点与可验证指标；源码不公开，不列路径。
// key 统一小写，路由大小写不敏感。
export const TECH_NOTES = {
  '/home': {
    title: '关于本站',
    kind: '站点',
    pitch: '用 3D 太阳系做导航，把 7 个独立演示收进一个可扫读的作品集。',
    highlights: [
      {
        title: '双后端渲染',
        detail: '优先 WebGPU，初始化失败自动回落 WebGL2；同一套场景代码跑两套后端。',
      },
      {
        title: '贴图预加载',
        detail: '12 张 2K 贴图并行加载，全部就绪后才显示场景，避免半成品画面。',
      },
      {
        title: '过渡衔接',
        detail: '行星放大与全屏遮罩共用一条时间轴，切路由时不会露出空场景。',
      },
    ],
    metrics: ['7 个可交互项目', '12 张 2K 贴图', 'WebGPU / WebGL2'],
  },

  '/lowcode': {
    title: '低代码工作台',
    kind: '编辑器',
    pitch: '拖拽搭页、数据驱动渲染，并把画布导出成零依赖 HTML。',
    highlights: [
      {
        title: '文档即唯一数据源',
        detail: '编辑器、预览、导出消费同一棵 JSON 文档树，不存在两套状态。',
      },
      {
        title: '节点级订阅',
        detail: '改一个属性只通知对应的 RenderNode，性能面板能看到最近更新的节点数。',
      },
      {
        title: '零依赖导出',
        detail: '文档、运行时、表达式解析器全部内联进一个 HTML，双击即开。',
      },
    ],
    metrics: ['零依赖导出', '节点级订阅', '命令式撤销重做'],
  },

  '/txtresume': {
    title: '文字简历',
    kind: '简历',
    pitch: '屏幕上是编辑式排版与纵深时间轴，纸面上是传统双栏简历，两套视图共享同一份数据。',
    highlights: [
      {
        title: '双视图同源',
        detail: '屏幕视图与打印视图都从同一份简历数据取数，改内容只改一个文件。',
      },
      {
        title: '时间轴只推进一次',
        detail: '3D 镜头入场后停帧，滚动只驱动相机进度，空闲不持续渲染。',
      },
      {
        title: '能力证据链',
        detail: '能力不单独维护，由每条成果上的能力标签汇总出证据。',
      },
    ],
    metrics: ['屏幕 / 打印双视图', '能力证据链', '减少动效降级'],
  },

  '/3d': {
    title: '3D 程序化城市',
    kind: '3D 渲染',
    pitch: '零模型、零贴图生成一座城市，并在上面做低空物流规划与审批。',
    highlights: [
      {
        title: '生成与渲染分离',
        detail: '生成层不依赖 three，可整体进 Worker；渲染层只消费城市数据契约。',
      },
      {
        title: 'AGL 航路规划',
        detail: '按离地高度做空域栅格，A* 禁止贴角并做 string-pulling 平滑。',
      },
      {
        title: '按需渲染',
        detail: '静止停帧；水面与生成动画按需开帧，实例化加距离 LOD 控制 drawcall。',
      },
    ],
    metrics: ['37 项 3D 单测', '~150 万三角形', '生成 110–305ms'],
  },

  '/bigscreen': {
    title: '数据中心大屏',
    kind: '数据大屏',
    pitch: '一屏压住健康度、告警、空间、时间、负载与事件六类信息，并支持 24 小时回放。',
    highlights: [
      {
        title: '单一 snapshot',
        detail: '7 个区块都从同一份快照切片，避免顶部告警数与队列数对不上。',
      },
      {
        title: '状态由阈值推导',
        detail: '颜色只表达状态，不人工指定；温度与负载变化会联动 PUE 和冷量余量。',
      },
      {
        title: '3D 只做空间索引',
        detail: '3D 区不承载读数、不提供漫游，具体数值留在 2D 面板。',
      },
    ],
    metrics: ['16 台机柜', '24h 回放', '明暗双主题'],
  },

  '/gismap': {
    title: 'GIS 地图内核',
    kind: 'GIS',
    pitch: '把 ArcGIS 地图模块重构成渲染引擎无关的内核、挂件、工具与零依赖分析引擎。',
    highlights: [
      {
        title: '内核契约',
        detail: '27 个方法覆盖图层、样式、绘制、投影与视口，组件不 import 任何引擎包。',
      },
      {
        title: '零依赖分析',
        detail: '自带 R-tree / 格网索引、缓冲、叠加、聚合与 Worker 执行链。',
      },
      {
        title: '坐标口径统一',
        detail: '对外一律经纬度，投影转换只发生在内核实现层，挂件与工具不感知 4326/3857。',
      },
    ],
    metrics: ['34 个省级面', '27 个内核方法', 'Worker 分析'],
  },

  '/tankgame': {
    title: '坦克大战',
    kind: '游戏',
    pitch: 'ECS + WebGPU 的斜视角 3D 竞技场，重点是架构底座而不是堆内容。',
    highlights: [
      {
        title: 'ECS 内核',
        detail: 'World / Query / Command / Event / Scheduler / FixedLoop 全部自研。',
      },
      {
        title: 'AI 分层',
        detail: '感知、FSM、Steering 与 A* 分开实现，难度只调参数与集火策略。',
      },
      {
        title: '关卡编排',
        detail: 'LevelDocument 驱动阶段状态机、波次导演与目标追踪，内容与逻辑解耦。',
      },
    ],
    metrics: ['31 项单测', '三档难度', 'ECS + WebGPU'],
  },

  '/scaffold': {
    title: '脚手架配置台',
    kind: '工程工具',
    pitch: '选择技术栈，在浏览器里现场合成一个完整工程，并解释每个文件为什么存在。',
    highlights: [
      {
        title: '规则驱动',
        detail: '选项摊平成上下文标志位，规则决定文件增删，结果可追溯到具体规则链。',
      },
      {
        title: '可比较',
        detail: '文件级 diff 加行级 LCS，切换选项后直接看到增删改。',
      },
      {
        title: '零依赖 ZIP',
        detail: '自己实现 CRC32 与 STORE / DEFLATE 写入器，不引第三方打包库。',
      },
    ],
    metrics: ['20 个选项', '规则链可追溯', '浏览器内合成'],
  },
};

/** 按路由取技术档案；大小写、末尾斜杠不敏感，未知路由回退到“关于本站” */
export function getTechNote(path = '') {
  const key = path.toLowerCase().replace(/\/+$/, '') || '/home';
  if (key === '/lowcodepreview') return TECH_NOTES['/lowcode'];
  return TECH_NOTES[key] ?? TECH_NOTES['/home'];
}
