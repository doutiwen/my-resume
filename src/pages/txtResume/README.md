# txtResume · 3D 铁路站牌简历

把整份简历放进一个黄昏低模铁路场景：沿时间轨道依次经过入口广场、工作 / 项目 / 教育站点、能力换乘厅、技能机务段与终点站。屏幕只保留全屏 3D 场景与极简导航 HUD，传统简历排版只保留给打印。

- 屏幕视图：`/txtResume`（`/` 也指向它）
- 纸面视图：`/resume/print`
- 最小尺寸：`1920 × 1080`，低于该尺寸不重排；不考虑移动端与窄屏

---

## 1. 实现思路

### 1.1 简历即世界，而不是网页叠一块 3D 背景

- **一条时间轨道**：`work / projects / education` 合并排序后的每段经历对应一座站台，时间越近越靠近镜头；
- **空间分区叙事**：轨道远端是入口广场，近端依次是能力换乘厅、技能机务段和终点 NOW；
- **所有内容都有 3D 载体**：姓名 / 定位 / 头像 / 量化指标在入口牌与指标牌上，站点信息在站牌上，能力与证据在双面板上，技能在分组卡片墙上，联系方式不进入页面；
- **传统排版只留给纸面**：屏幕 DOM 只有全屏画布、极简 HUD 和隐藏的打印视图。

### 1.2 内容与渲染彻底解耦，构建期一次固化

- 浏览器端**只负责渲染与交互**，不做文字测量、断行、字体图集或正文 canvas 绘制；
- 这些工作全部前移到 Node 侧：Vite 插件在 dev 启动 / build 开始 / 配置变化时执行「转换 → 排版 → 烘焙 → 写清单」；
- 运行时拿到的是已经确定的世界清单与静态 PNG，改内容只需改 [resume.config.js](./resume.config.js)。

### 1.3 数据驱动，不向示例数据写死

- 时间站点数量、时间跨度、经历类型、技术栈、项目链接、能力证据、技能分组数量都由配置推导；
- 站点位置、轨道长度、能力分页、技能网格、指标牌折行全部运行时（构建期）计算，代码中不出现具体人名、公司名或固定 ID；
- 内容超出版面时构建期抛出带站点名称的错误，而不是运行时裁切。

### 1.4 可读性优先

- 烘焙像素密度按 1080P 到站机位反推，实际贴图约 2 倍超采样；
- 所有站点常驻自己的完整信息牌，离开站点后详细信息不会消失；
- 信息密度高的牌面（项目双栏、能力证据）使用更大物理尺寸、自动缩放与分页；
- 3D 文字不可选中，因此联系方式不保留，项目链接用隐形点击平面承接。

### 1.5 低模氛围 + 实例化性能

- 轨道、山脊、植被全部使用非索引三角面保留低模块面感；
- 树木、灌木、草、落叶全部使用 `InstancedMesh`；植被使用白色材质 + `instanceColor` 逐株着色；
- 树木与草地共享同一套顶点风场；落叶纯 CPU 状态机驱动，但活动区域跟随镜头并环形回绕，粒子数不随世界变大而膨胀。

---

## 2. 配置：只改一个文件

内容配置在页面根目录的 [resume.config.js](./resume.config.js)，填好内容后 dev/build 会自动重新生成场景数据与牌面贴图。

```js
export default {
  updatedAt: '2026.12', // 进行中经历的时长、终点站更新时间
  version: '1.0',
  basic: { name, title, tagline, avatar }, // avatar 填 common/img/ 下文件名或完整 URL
  metrics: [{ value: 4.5, decimals: 1, unit: '年', label: '前端开发经验' }],
  capabilities: [{ id: 'arch', name: '架构设计', desc: '...' }],
  work: [{
    start: '2018.07', end: '2019.08', // end 省略 / null / '至今' 表示至今
    title: '初级前端工程师', company: '...', role: '...',
    points: [
      '普通成果',
      { text: '计入能力证据的成果', capabilities: ['arch', 'eng'] },
    ],
    stack: ['HTML5', 'CSS3'],
  }],
  projects: [{
    start, end, title, company, role,
    problem: '当时的问题',
    decisions: ['关键取舍'],
    results: ['结果一', { text: '结果二', capabilities: ['viz', 'perf'] }],
    stack: [...],
    links: [{ label: '源码', url: 'https://...' }], // 也支持直接写 URL 字符串
  }],
  education: [{ start, end, school, major, note }],
  skills: [{ group: '语言', items: [{ name: 'JavaScript', level: '精通', years: 6 }] }],
};
```

约定：

- `work / projects / education` 分开填写，不需要 `id`、`type`，转换层会自动按开始时间排序并生成 `work-1 / project-1 / edu-1` 形式的 id；
- `points` / `results` 中可以写字符串，也可以写 `{ text, capabilities: ['arch'] }` 做能力证据标注；`capabilities` 引用 `capabilities[].id`；
- 可选字段缺失时自动补默认值（空数组 / 空字符串 / `end: null`）；
- **不保留联系方式**：`email / phone / location / links` 等字段在转换白名单中直接丢弃，不会进入 3D 或打印简历；
- 内容过长会在构建期抛错并指出站点 / 能力 / 条目，提示精简。

---

## 3. 数据流与构建期静态生成

```text
resume.config.js
      ↓  Vite 插件（dev 启动 / build 开头执行，改配置后 dev 自动重跑）
normalizeResume        配置 → 渲染模型（排序、自动 id、默认值、能力证据、时间跨度）
buildWorldLayout       渲染模型 → 站点位置、功能区、导航顺序、默认聚焦
bakeResumeBoards       @napi-rs/canvas 把全部牌面文字烘焙成透明 PNG
      ↓
src/generated/txtResume/         （gitignore）
  world.json                     渲染模型 + 布局 + 能力交互元数据
  assets.js                      静态 PNG 导入映射
  assets/*.png                   牌面贴图
      ↓
virtual:resume-world → 运行时 TimelineScene / ResumePrint
```

### 3.1 一次页面加载发生了什么

1. Vite 启动或 build 开始时，[vite-resume-world.js](../../../../scripts/vite-resume-world.js) 动态 import `resume.config.js`；
2. `normalizeResume` 把简化配置转成统一渲染模型；
3. `buildWorldLayout` 生成纯布局清单（站点 u 值、功能区位置、`stops` 导航顺序、`initialFocus`）；
4. `bakeResumeBoards` 清空并重建 `src/generated/txtResume/assets/`，写出全部 PNG、`assets.js` 与 `world.json`；
5. 插件把渲染模型与布局挂到 `virtual:resume-world`；
6. [resume.js](./common/data/resume.js) 读取虚拟模块，并通过 `generated/assets.js` 解析静态 PNG URL、解析本地头像；
7. [ResumeWorld.vue](./common/components/ResumeWorld.vue) 挂载并创建 [TimelineScene.js](./common/three/TimelineScene.js)；
8. 场景加载全部牌面贴图、构建轨道 / 站台 / 功能区 / 植被、启动渲染循环与交互；
9. [ResumePrint.vue](./common/components/ResumePrint.vue) 直接消费同一份归一化数据，保证打印与 3D 同源。

### 3.2 开发期热更新行为

- 修改 `resume.config.js`：插件重新执行完整生成流程，失效虚拟模块与 `generated/assets.js` 模块，然后触发整页刷新；
- 修改烘焙脚本或 `vite-resume-world.js`：Vite 自动重启服务并重新生成；
- 生成目录 `src/generated/txtResume/` 不提交仓库，每次 dev/build 都从配置重建。

### 3.3 字体与依赖

- 构建期烘焙使用 devDependency `@napi-rs/canvas`；
- 默认自动查找系统中文字体（Windows 微软雅黑 / Linux Noto / macOS PingFang）；
- 也可用环境变量 `RESUME_FONT_PATH` 指定字体文件；
- 生产构建还会把固化的内容模型与布局输出为 `dist/resume-world.json`（现有 gzip 插件会压缩为 `.gz`）。

---

## 4. 模块职责与代码结构

```text
src/pages/txtResume/
├── index.vue                       页面壳：全屏 ResumeWorld + 隐藏打印视图 + 1920×1080 最小尺寸
├── resume.config.js                唯一内容配置
├── print/index.vue                 /resume/print 打印预览路由
└── common/
    ├── components/
    │   ├── ResumeWorld.vue         全屏画布 + HUD + 键盘 / 打印 / 指针事件 + 交互分发
    │   └── ResumePrint.vue         传统双栏纸面视图
    ├── data/resume.js              运行时数据适配（虚拟模块 + 静态贴图 URL + 头像解析）
    ├── contracts/                  构建期与运行时共享契约
    │   ├── boardKeys.js            牌面 key 与输出文件命名规则
    │   └── interactionActions.js   3D 交互动作（ACTION）与站点类型（STOP_KIND）常量
    ├── pipeline/
    │   ├── normalizeResume.js      配置 → 渲染模型转换与校验
    │   ├── buildWorldLayout.js     渲染模型 → 世界布局清单
    │   ├── boardSpecs.js           牌面世界尺寸、站位与烘焙密度
    │   └── __tests__/              配置转换 / 布局 / 烘焙清单单测
    ├── vegetation/
    │   └── foliageGeometry.js      草簇 / 飘叶 / 针叶 / 阔叶 / 灌木 / 树干几何工厂
    ├── utils/geometry.js           值噪声与硬边几何通用工具
    ├── three/
    │   ├── TimelineScene.js        3D 世界：轨道 / 地形 / 站点 / 功能区 / 机位 / 拾取 / 环境效果
    │   ├── style/                  色板、材质、天空、后期、风场
    │   ├── boards/
    │   │   ├── StationBoard.js     站点牌贴图切换 + 项目链接点击层
    │   │   └── bakedBoards.js      预烘焙贴图加载与平面创建
    │   └── world/exhibitStructure.js 站台板 / 门架 / 牌框通用构建器
    ├── composables/
    │   ├── useReducedMotion.js
    │   └── useResumeTour.js        一键漫游状态机
    └── img/                        头像等本地图片
scripts/
├── vite-resume-world.js            预生成 Vite 插件（virtual:resume-world + 产物写出）
└── resume-world/
    ├── index.js                    烘焙编排入口（组装 + 写出 PNG）
    ├── canvas.js                   字体、画布与通用绘制工具
    ├── wrapText.js                 构建期断行工具（纯函数）
    └── bakers/
        ├── fixed.js                入口 / 指标 / 终点 / 取票机
        ├── station.js              工作 / 项目 / 教育站点
        ├── capability.js           能力菜单 / 证据分页 / 交互元数据
        └── skills.js               技能机务段
```

### 4.1 配置与数据层

- **[normalizeResume.js](./common/pipeline/normalizeResume.js)**
  - 将 `work / projects / education` 合并为按开始时间排序的 `timeline`，按类型生成 `work-1 / project-1 / edu-1`；
  - 统一工作 / 项目 / 教育条目的展示字段，补齐 `bullets / stack / links / decisions / results` 等默认值；
  - 派生 `derived.timelineSpan`、`workTimeline / projectTimeline / eduTimeline`、`capabilityEvidence`（将 `points / results` 中带 `capabilities` 的条目汇总到对应能力下，并记录来源 `entry`）；
  - 校验必填字段、时间顺序、重复能力 id、指标数值等，错误信息带字段路径；
  - 白名单拷贝，丢弃任何联系方式字段。

- **[buildWorldLayout.js](./common/pipeline/buildWorldLayout.js)**
  - 纯函数，不依赖 Three / DOM / Canvas；
  - 把时间跨度映射到轨道参数 `u`：站点区间 `0.12 ~ 0.70`，相邻站最小间距 `0.08`；重叠站点先向后推，末端越界再从后向前压回；
  - 功能区固定在近端：入口 `0.03`、能力 `0.77`、技能 `0.84`、终点 `0.92`；
  - 输出 `stops` 导航顺序、`zones`、年份刻度、默认聚焦 `initialFocus`（配置指定或最近经历）；
  - 站点带 `order / shortLabel / period / duration / startYear / type` 等展示派生信息。

- **[boardSpecs.js](./common/pipeline/boardSpecs.js)**
  - 世界单位尺寸与烘焙密度单一来源：
    - 入口 3×1.3、指标 0.96×0.58、终点 2.4×1.05、取票机 0.44×0.32；
    - 工作 2.0×0.94、项目 2.7×1.36、教育 1.9×0.86（居中高度也在此定义）；
    - 能力菜单 1.05×1.3、能力详情 1.95×1.3、技能 2.9×1.3；
    - 除取票机 1100 px/unit 外，其余 900 px/unit；
  - `CAPABILITY_PANEL_LAYOUT` 定义能力双面板横向间距与前后位置。

- **[boardKeys.js](./common/contracts/boardKeys.js)** / **[interactionActions.js](./common/contracts/interactionActions.js)**
  - `BOARD_KEY` 提供 `entry / metric(i) / station(id) / capabilityMenu(id) / capabilityDetail(id,page) / skills / ticket / terminal` 等 key；
  - `boardFileForKey` 处理固定牌面的文件名特例（`entry-board.png` 等）；
  - `ACTION` 统一 `print / open-link / capability-select / capability-page`；
  - `STOP_KIND` / `NAV_STOP_KINDS` 统一站点类型，供布局、场景、HUD 与漫游共用。

### 4.2 构建期烘焙

- **[scripts/resume-world/index.js](../../../../scripts/resume-world/index.js)**
  - 入口 `bakeResumeBoards({ resume, world, assetsDir })`；
  - 依次生成入口 / 指标 / 站点 / 能力 / 技能 / 终点 / 取票机牌面，收集 `{ boards, capability }` 并写盘；
  - 返回的 `capability` 是交互元数据：`order`、`defaultId`、`menuRows`、各能力的 `pages`（每页 `key / evidence / prev / next`）及空态兜底 key。

- **[canvas.js](../../../../scripts/resume-world/canvas.js)** 与 **[wrapText.js](../../../../scripts/resume-world/wrapText.js)**
  - 字体注册、世界坐标到画布像素换算、文本块绘制、分隔线、圆角框、标签行、自动字号工具；
  - 透明背景 PNG 输出；所有文本均为静态贴图，运行时无需字体。

- **bakers**
  - `fixed.js`：入口名牌（含头像留白）、指标牌、终点牌、取票机票面；
  - `station.js`：
    - 工作牌：标题 + 时间/公司/角色 + 自动字号成果 + 技术栈标签行；
    - 项目牌：双栏展示牌（问题 / 关键取舍 | 结果 / 技术栈 / 项目链接），整体缩放适配，链接同时输出点击矩形；
    - 教育牌：学校 + 专业/时间 + 备注；
    - 放不下时抛带站点信息的构建错误；
  - `capability.js`：为每个能力烘焙选中态菜单牌；详情按证据高度贪心分页（最多 8 页），页面输出证据块与上一页 / 下一页点击矩形；
  - `skills.js`：按 `skills` 分组生成 1~2 列卡片网格，必要时整体缩小字号。

### 4.3 3D 场景

[TimelineScene.js](./common/three/TimelineScene.js) 负责生命周期、子系统编排、渲染循环与交互：

- **坐标约定**：沿轨道每点构造右手系基 `(side, localUp, forward)`，`side × localUp = -tangent`；枕木、护栏、站台与牌面都基于该基底，避免左手系旋转导致偏斜。
- **轨道与路基**：CatmullRom 曲线 + 放样路基 + 实例化枕木 + 双管铜轨 + 石墩 + 远端护栏；站点超过 8 个时沿两端切线延长轨道。
- **站点**：每站一个 Group，常驻自己的 `StationBoard`（完整烘焙牌面）；不同经历类型使用不同牌面尺寸与牌心高度。
- **功能区**：入口（主牌 + 头像 + 指标牌）、终点（铭牌 + 可点击取票机）、能力换乘厅（菜单 + 详情双面板）、技能机务段（单块技能牌）。
- **通用结构构建**：[exhibitStructure.js](./common/three/world/exhibitStructure.js) 提供 `addPlatform / addGantry / addBoardFrame / addExhibitStructure`，以 `standard / entry / terminal` 牌框预设统一站台、门架与牌框，站点和功能区共用。
- **牌面展示**：[bakedBoards.js](./common/three/boards/bakedBoards.js) 统一加载全部静态贴图；[StationBoard.js](./common/three/boards/StationBoard.js) 为单位平面切换贴图并生成项目链接透明点击层。
- **能力换乘厅交互**：`applyCapabilityState` 根据当前能力与页码切换菜单 / 详情贴图，并重建菜单行、证据条与翻页按钮的点击平面；点击能力行切换能力，点击证据跳转来源站点，点击翻页按钮翻页。
- **机位与运镜**：
  - `overview` 总览：按轨道包围盒框住整条线路；
  - `dock` 到站：按牌面尺寸与画幅自适应距离；
  - 沿轨飞行 / 机位补间使用 `easeInOutCubic`，`isCameraMoving()` 供漫游判断补间是否完成。
- **拾取**：`Raycaster` 只检测 `pickables`；从命中的对象向上遍历 `userData`，功能区内的动作优先于父级站点聚焦；命中结果包含 `action / spotId / url / capabilityId / delta`。
- **植被**：
  - [foliageGeometry.js](./common/vegetation/foliageGeometry.js) 生成叶片、草簇、两套针叶 / 阔叶树冠、两套灌木与树干枝条几何；
  - 树木 / 灌木使用 `InstancedMesh` + `instanceColor` 做逐株色差与少量暖秋色；
  - 草木摆动通过 `style/wind.js` 注入顶点着色器，与 CPU 落叶共用同一阵风公式；
  - 落叶使用 240 片实例，活动区域跟随镜头平滑过渡，总览放大叶片并扩大区域，到站收拢到当前注视点附近；x/z 环形回绕，休眠叶跳过矩阵写入。
- **环境风格**：`style/` 下包含色板、toon / 金属 / 发光 / 草地材质、程序化天空与 PMREM 环境、后期链、风场。
- **降级**：`prefers-reduced-motion` 下不推进时间，运镜直接落位，落叶静止。

### 4.4 HUD、漫游与打印

- **[ResumeWorld.vue](./common/components/ResumeWorld.vue)**
  - 挂载画布宿主、创建 / 销毁场景、注册窗口级事件；
  - 从 `world.stops` 按已落地站点类型过滤 HUD 导航；
  - 统一处理 3D 拾取动作：`print` 打印、`open-link` 新标签打开链接、`spotId` 聚焦站点；
  - `?spot=...` 直达站点；
  - WebGL 初始化失败时显示打印简历入口。

- **[useResumeTour.js](./common/composables/useResumeTour.js)**
  - 按导航顺序执行漫游；等待镜头补间（7 秒超时兜底）后按站点类型停留；
  - 停留时长：项目 4.8s、工作 4.2s、能力 4.5s、技能 3.8s、入口 3.4s、教育 3.2s、终点 3s；
  - `token` 控制异步循环取消；再次点击按钮、手动切站、总览、点击画布、键盘、打印都会中止漫游。

- **打印**
  - [ResumePrint.vue](./common/components/ResumePrint.vue) 使用同一份归一化数据，保留工作 / 项目 / 教育 / 技能等纸面内容，不含联系方式；
  - `/resume/print` 与 `Ctrl + P` 使用同一组件；
  - `beforeprint` 停止场景循环与漫游，`afterprint` 恢复；
  - 打印样式解除最小 1920px 尺寸限制。

### 4.5 测试

- 现有 3 个测试文件、19 项测试：
  - `normalizeResume.spec.js`：配置转换、字段默认值、联系方式白名单、证据汇总、错误校验；
  - `buildWorldLayout.spec.js`：站点时间映射、最小间距、动态数量、功能区、默认聚焦；
  - `bakeManifest.spec.js`：烘焙 PNG 与清单一致性、牌面尺寸、项目链接 / 能力证据 / 翻页命中区域不越界、空配置兜底、多页分页、排版溢出构建报错。

---

## 5. 场景结构与交互

沿轨道顺序：

```text
入口广场 → 教育/工作/项目时间站点 → 能力换乘厅 → 技能机务段 → 终点 NOW（取票机/打印）
```

- **入口广场**：主站名牌展示姓名、职位、定位与头像；下方按 `metrics` 数量自动排布量化指标牌（每行最多 4 个，多行自动缩放）。
- **时间站点**：每个站台常驻自己的完整烘焙信息牌，镜头离开后仍保留详细内容；工作牌含成果与技术栈标签，项目牌为双栏展示牌（问题 / 关键取舍 / 结果 / 技术栈 / 项目链接），教育牌含学校、专业时间与备注。
- **能力换乘厅**：左菜单列出全部能力与证据条数，右侧显示选中能力的证据详情并自动分页。点击能力行切换；点击翻页按钮翻页；点击证据条目跳转到其来源时间站点。
- **技能机务段**：按 `skills` 分组生成卡片网格，展示技能名、熟练度与年限。
- **终点站**：显示 `updatedAt` 与版本，旁边取票机点击触发打印。
- **项目链接**：项目展示牌上的链接标签为可点击区域，点击后新标签页打开。

### HUD 与操作

- 左下角 HUD：当前地点、总览、上一站 / 下一站、一键漫游、入口 / 时间站点 / 能力 / 技能 / 终点快捷跳转、打印简历、打印预览。
- 一键漫游：按导航顺序自动串联全部站点，到站后按牌面信息密度停留数秒；再次点击按钮、手动切站 / 回总览、点击场景、键盘操作或打印都会中止漫游。
- 场景内点击：点击站台/功能区聚焦；点击项目链接打开外链；点击取票机打印；点击能力菜单/分页/证据触发对应动作。
- 键盘：`← / →` 上一站 / 下一站，`Esc` 返回总览。
- 直达某个站点的调试链接：`/txtResume?spot=entry`、`?spot=capability`、`?spot=skills`、`?spot=terminal`、`?spot=work-3` 等。

### 尺寸、降级与打印

- 页面根节点设置 `min-width: 1920px; min-height: 1080px`，不考虑移动端与窄屏兼容。
- `prefers-reduced-motion` 下运镜与风场保持静态；WebGL 初始化失败时提示并提供 `/resume/print` 入口。
- `/resume/print` 与 `Ctrl + P` 共用同一份转换后的数据输出传统双栏纸面简历，联系方式已移除；打印时暂停 3D 渲染。

---

## 6. 开发与扩展

```bash
npm run dev                # 启动开发服务（默认 http://localhost:8088/txtResume）
npx vitest run src/pages/txtResume/common/pipeline/__tests__
npm run build              # 生产构建
```

开发时修改 `resume.config.js` 会自动重新转换、烘焙并整页刷新；如修改 `scripts/vite-resume-world.js` 或烘焙脚本，Vite 会自动重启服务。若运行环境缺少中文字体，可设置 `RESUME_FONT_PATH` 后重新启动。测试覆盖配置转换、世界布局，以及烘焙产物与交互清单完整性（牌面文件、PNG 尺寸、链接/证据命中区域范围、分页与兜底牌面）。

### 常见改动入口

- **新增一类牌面 / 功能区**：在 `boardSpecs.js` 定义尺寸与密度 → 在 `contracts/boardKeys.js` 加 key → 在 `bakers/` 添加版式并接入 `resume-world/index.js` → 在 `TimelineScene` 构建功能区并加载贴图 → 在 `bakeManifest.spec.js` 补清单断言；
- **调整站台 / 牌框外观**：改 `three/world/exhibitStructure.js` 的牌框样式预设或门架参数，站点与功能区共用；
- **调整植被**：几何在 `vegetation/foliageGeometry.js`，数量 / 色差 / 摆放 / 风摆参数在 `TimelineScene.buildFoliage` 与 `buildLeaves`；
- **调整机位或漫游**：各站点 `dockPose` / `zoneDockPose` 在 `TimelineScene`，漫游节奏与停留时长在 `useResumeTour.js`；
- **调整打印**：改 `ResumePrint.vue` 与 `print/index.vue`，仍复用同一份归一化数据。

---

## 7. 已知边界

- 构建期依赖 `@napi-rs/canvas` 与可用中文字体；生成目录 `src/generated/txtResume/` 不提交仓库。
- 能力证据分页目前最多 8 页，技能牌最多按 1~2 列网格排布；超出可读范围会在构建期报错。
- 仅支持 1920×1080 及以上桌面视图，不做移动端、窄屏与触控适配。
- 当前 `resume.config.js` 内仍是示例占位内容，替换为真实内容后无需改场景代码。
