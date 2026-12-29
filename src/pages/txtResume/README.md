# 文字简历页（txtResume）

以「文字简历」为内容基底的作品集页面。屏幕上是编辑式排版 + 纵深时间轴，纸面上保留传统双栏简历模板，两套视图共享同一份数据。

- 屏幕视图：`/txtResume`（`/` 也是它）
- 纸面视图：`/resume/print`（打印预览 + 打印入口）

---

## 1. 设计目标与边界

只解决三个问题：

1. **文字优先**：所有信息都能在没有任何 3D、没有任何动画的情况下读完。
2. **结构即新意**：新奇感来自「时间」这条主轴，而不是配色、粒子或滚动特效。
3. **一稿两投**：屏幕上是作品集，打印出来是可投递的传统简历。

明确不做：滚动劫持、自动旋转、粒子背景、3D 文字渲染、鼠标跟随光晕、百分比技能条、自评打分。

---

## 2. 目录结构

```
src/pages/txtResume/
├── index.vue                     页面壳：两套视图挂载 + 章节锚点定义
├── print/index.vue               纸面视图独立路由（/resume/print）
└── common/                       放 common 下是为了避开 vite-plugin-pages 自动生成路由
    ├── data/resume.js            唯一内容源 + 派生数据
    ├── components/
    │   ├── HeroIntro.vue         首屏：姓名、量化指标、联系方式、导出入口
    │   ├── SectionHeading.vue    编号章节标题（01 / 工作经历 / EXPERIENCE）
    │   ├── AnchorNav.vue         sticky 章节导航 + 阅读进度条
    │   ├── TimelineStage.vue     工作经历：3D 画布 + HTML 条目
    │   ├── ProjectDeck.vue       项目：CSS 3D 翻转卡
    │   ├── CapabilityRail.vue    能力：证据条数 + 可展开的证据链
    │   ├── SkillEducation.vue    技能分组 + 教育背景
    │   ├── CountUp.vue           数字滚动计数
    │   └── ResumePrint.vue       纸面视图（传统双栏模板）
    ├── three/
    │   ├── buildNodes.js         履历 → 3D 布局（纯函数）
    │   └── Timeline3D.js         Three 场景：轨道 / 站牌 / 扫描线、按需渲染
    ├── composables/
    │   ├── useReducedMotion.js   系统「减少动效」偏好
    │   └── useCountUp.js         数字计数
    ├── directives/reveal.js      v-reveal：进入视口淡入上移，只触发一次
    └── styles/tokens.scss        设计 token（颜色 / 字号 / 间距 / 动效）
```

---

## 3. 数据层：改内容只改一个文件

`data/resume.js` 是唯一定义**简历正文**的地方：姓名、经历、项目、技能、教育都只在这里写一次。组件里只允许出现章节标题这类结构性文案（如「工作经历」），任何一条经历或成果都必须走数据。

### 字段约定

```js
basic:        { name, title, tagline, location, email, phone, avatar, links[] }
summary:      [{ value, decimals?, unit, label }]        // 首屏三条量化指标
capabilities: [{ id, name, desc }]                       // 能力维度
timeline: [
  {
    id, type: 'work' | 'project' | 'edu',
    start: 'YYYY.MM', end: 'YYYY.MM' | null,             // null = 至今
    title, org, role,
    bullets: [{ text, capabilities: ['arch', 'perf'] }], // 标注就是能力证据
    stack: [], links: [{ label, url }],
    // type === 'project' 额外字段：
    problem, decisions: [], results: []
  }
]
skills:       [{ group, items: [{ name, level, years }] }]
meta:         { updatedAt, version }                     // updatedAt 参与时间范围计算
```

### 派生数据

| 导出 | 用途 |
| --- | --- |
| `timelineAsc` / `timelineDesc` | 3D 用正序，列表用倒序 |
| `workTimeline` | 工作经历列表 |
| `timelineSpan` | 3D 时间轴的起止年份 |
| `capabilityEvidence` | 能力 → 证据列表，由 `bullets[].capabilities` 汇总 |

`capabilityEvidence` 是这套数据的核心约束：**能力不单独维护**，只在每条成果上打标签，页面上展示的「N 条证据」和展开内容都从标签汇总而来。这样不会出现「技能写 90%，但经历里找不到对应成果」的情况。

### 新增一段经历

1. 在 `timeline` 里加一条，`type` 选 `work` / `project` / `edu`；
2. 每条成果用「动作 + 对象 + 可验证结果」写，并在 `capabilities` 里标注维度 id；
3. 若要新增能力维度，在 `capabilities` 里加 `{ id, name, desc }`，然后给相关成果补上该 id。

页面不需要任何改动。

---

## 4. 屏幕视图实现思路

### 4.1 首屏（HeroIntro）

- 版式：站点返回入口 →「岗位」眉题 → 超大姓名（`clamp(3rem, 7.2vw, 6.5rem)`）→ 一句话定位 → 三条量化指标 → 联系方式 → 操作按钮。
- 三条指标用 `CountUp` 做一次性计数（900ms，easeOutCubic），挂载即播放，不依赖滚动。
- 3D：**只做一次镜头推进**。页面挂载后 1.8s 内把时间轴相机从远端推到 55%，结束后不再请求帧，画布降为 30% 不透明度的背景。首屏文字不依赖 WebGL，也不等 3D 就绪。
- 窄屏（< 900px）与「减少动效」直接不创建场景。

### 4.2 纵深时间轴（TimelineStage + Timeline3D）

**布局约定**：`Z 轴 = 时间`（远端是过去，近端是现在），工作经历向上生长，项目向下生长，教育贴着轴线。这个约定写在 `buildNodes.js` 顶部，所有几何都从它推导。

**语义映射**（这一版重点解决「动是动了，但看不出是什么」）：

| 场景元素 | 表示什么 |
| --- | --- |
| 两条钢轨 + 枕木 | 一条向时间深处延伸的轨道，给纵深一个熟悉参照物 |
| 跨轨门架 | 一段经历 |
| 站台牌（编号 + 时间段 / 职位 / 在岗时长） | 这段经历的可读信息；背板与吊臂让它挂在横梁上而不是浮在画面里 |
| 年份刻度尺（尺身 + 每年短齿 + 五年长齿） | 时间尺度；当前站点起始年份的刻度换成朱砂并拔高一截 |
| 终点 NOW 虚线 + 车挡 | 时间轴的终点（数据更新时间），轨道到此为止 |
| 朱砂扫描线 + 已走过的钢轨高亮 | 当前读到的时间位置 |
| 左上角 `TIME AXIS / 年份 / N 段` | 与站牌同步的读数 |

**分工**：

- `buildNodes.js`：纯函数，把 `timeline + span` 映射成节点（`startZ / endZ / dir / height / side / period`）与年份刻度。没有任何 Three 依赖，可以单独单测。
- `Timeline3D.js`：只画轨道、门架、时长线、扫描线，**不渲染 3D 文字**。
- `TimelineStage.vue`：DOM 层。左侧 sticky 画布，右侧文字条目；视口中段的条目 → 镜头对准对应站牌。

**运镜**：

- 详情页由 `setActive(id)` 驱动：条目进入视口中段时，镜头滑到该站牌并停住（`focus` 向目标值 lerp，收敛即停帧）。这一节内容短，如果按滚动进度连续飞行，一屏就会把整条轴掠过，什么都看不清。
- 首屏的入场推进仍走 `setProgress(0~1)`，与「只做一次镜头推进」的约定一致。

**关键实现**：

| 问题 | 做法 |
| --- | --- |
| 镜头移动 | `setActive` 只改目标焦点，`loop` 里 lerp 到目标后停帧；首帧用 `setActive(id, true)` 直接落位 |
| 文字清晰 | 年份与站牌标签由世界坐标 `project()` 到画布坐标，再由 HTML 绝对定位渲染；带取整比对，避免亚像素变化每帧推给 Vue |
| 标签不打架 | 站牌左右交替挂载，并按投影位置统一定在门架外侧，避免沿视线叠成一团 |
| 站台牌实体 | HTML 文字叠在 three 背板上：`PLATE_WIDTH / PLATE_HEIGHT` 与 CSS 的固定尺寸一一对应，背板按该深度反推世界尺寸并 billboard 到相机平面；吊臂从横梁端点拉到牌子底边，两端各有一颗螺栓 |
| 时长与编号 | `buildNodes.js` 用 `formatDuration` 算出「X 年 Y 个月」，编号按时间正序补零，和右侧列表共用同一份数据 |
| 年份刻度尺 | 尺身是一条细轨，刻度做成**竖直短柱**（这个俯视角下平铺刻度几乎只剩一条线），逢五年加高；当前年份换成朱砂并放大 1.7 倍；年份文字按屏幕纵向间距去重，每 16px 最多一条，避免远端挤成一坨 |
| 终点标记 | `buildNodes` 输出 `endZ` 与 `endLabel`，轨道、枕木、刻度尺都铺到 `endZ` 为止；虚线与车挡用 `fog: false` 保证在远端仍可读，NOW 文字的透明度下限 0.85、缩放下限 0.72 |
| 后期 | `EffectComposer`：RenderPass → `UnrealBloomPass`（阈值 0.9 / 强度 0.16，只让朱砂与扫描线溢光）→ `OutputPass` 统一色调映射与色彩空间；渐晕与颗粒用 CSS 叠在画布之上，省一次全屏 pass |
| 动效 | 到站用 `focusTo` 的 480ms `easeInOutCubic` 补间，首屏入场仍走跟随式插值；当前站的自发光由 `updateEmissive` 缓动上灯；`prefers-reduced-motion` 下补间与上灯全部直接落位 |
| 材质与光 | `MeshStandardMaterial` + 一张 canvas 渐变环境贴图（`PMREMGenerator`）给金属提供反射；半球光打底、一盏方向光负责轮廓，`ACESFilmic` 压高光 |
| 几何细节 | 钢轨拆成轨底 / 轨腰 / 轨头三段，枕木有厚度，扣件螺栓用 `InstancedMesh`；门架立柱是圆柱，带柱脚底板与节点板 |
| 阴影 | 只用一盏方向光投影（`PCFShadowMap` + `shadow.radius`，1024），配合 `ShadowMaterial` 接影地面，背景仍然透出 CSS 面板渐变；主光跟随焦点移动 |
| 已走过的站 | `syncTraveler` 按「焦点 - 站点」计算淡出，2.6 个世界单位内退场，避免近景出现一个巨大的空门架；标签同步隐藏 |
| 深度可读 | `THREE.Fog` 把远端淡进背景；远处标签同时降低不透明度与字号 |
| 滚动节奏 | 条目 `min-height: 46vh`、舞台 `max-height: 620px`，保证 sticky 覆盖足够长的阅读区间 |
| sticky 失效 | 页面根节点的 `overflow-x: hidden` 会把 `overflow-y` 算成 `auto`，`.resume-page` 自己变成滚动容器；改用 `overflow-x: clip`，并给左列 `align-self: stretch` |
| 性能 | 透视相机固定角度（不提供旋转 / 缩放 / 拖拽）、枕木与螺栓用实例化网格、`DPR ≤ 2`、空闲不跑帧（后期也只在有变化时渲染）；后期初始化失败时自动退回直出 |
| 打印 | 监听 `beforeprint / afterprint` 暂停与恢复渲染 |
| 降级 | 无 WebGL / 宽度 ≤ 960（单列布局）/ `prefers-reduced-motion` → 隐藏画布，切到 CSS 轴线 + 隔年标注的年份列表 |

**可调参数**（都在 `Timeline3D.js` 顶部）：`FOG_NEAR / FOG_FAR` 控制能看多远，`CAM_BACK / CAM_HEIGHT / CAM_SIDE / CAM_FOV` 控制机位与视角，`TRACK_HALF / TIE_GAP / GATE_HALF` 控制轨道与门架尺度，`PASSED_FADE` 控制走过站点的淡出距离，`PLATE_WIDTH / PLATE_HEIGHT` 必须与 `TimelineStage.vue` 里 `.tl__label-node` 的尺寸保持一致，`SPAN_Z / SPAN_PAD`（在 `buildNodes.js`）控制整条轴的长度与留白。

**精细化设计稿**：`docs/design-timeline-stage.html`。静态稿，用真实投影参数画的，包含更远的机位、更稀的枕木、带编号与引线的站台牌、年份刻度尺、NOW 端点与 HUD 规格；确认后再落到上面的实现。

### 4.3 项目卡片（ProjectDeck）

- 正面写「当时的问题」，背面写「关键取舍 + 结果 + 技术栈」。
- 用 CSS `transform: rotateY(180deg)` + `backface-visibility: hidden` 做翻转，**不用 WebGL**：文字始终是 HTML，可选中、可读屏、可打印。
- 卡片是 `role="button"` + `tabindex="0"`，支持 Enter / Space 翻转，`aria-expanded` 同步状态。
- `prefers-reduced-motion` 下取消翻转变换，直接切换面。

### 4.4 能力（CapabilityRail）

- 每行：序号、能力名、说明、证据条数。
- 点开列出证据，每条带来源（时间 + 公司）与原文，形成「能力 → 事实」的可追溯链。
- 数据全部来自 `capabilityEvidence`，组件不做任何二次判断。

### 4.5 动效系统

- 统一三档时长（200 / 400 / 600ms）与缓动 `cubic-bezier(.22, 1, .36, 1)`，定义在 `tokens.scss`。
- 入场用 `v-reveal`：IntersectionObserver 触发一次，元素显现后立即断开观察，回滚不重播。
- 章节标题在显现时播一次 `clip-path` 擦除。
- 系统开启「减少动效」时，全部位移与淡入直接落位。

---

## 5. 纸面视图与打印

### 5.1 机制：同一个文档，两个视图，媒体查询切换

打印**不是**离屏渲染，也不是截图：

```
index.vue
├── .screen-view   屏幕可见，@media print 时 display: none
└── .print-view    屏幕 display: none，@media print 时 display: block
```

浏览器打印时会用 `print` 媒体重新解析样式、重新布局并分页，所以两份 DOM 同时存在互不干扰。屏幕态下打印视图不参与布局、不绘制、不解码图片，几乎没有运行时成本。

### 5.2 为什么不做成 iframe / 独立窗口

iframe 需要自己等子文档字体与图片加载完成，Safari 上还有兼容问题；`window.open` 容易被拦截。同一文档切媒体是最稳的路径，而 `/resume/print` 独立路由已经能满足「干净页面 + 无头浏览器导出 PDF」的场景。

### 5.3 纸面视图的规则

- 版式照搬原模板：渐变头部 + 左侧栏（关于我 / 技能 / 指标）+ 右侧时间线。
- 只做印刷适配：
  - 渐变换成同色系纯色块，并且 `print-color-adjust: exact`，避免「浏览器默认不打印背景」导致白底白字；
  - 去掉卡片阴影与圆角，改细边框；
  - 技能百分比条换成「熟练度 + 年限」文字；
  - 尺寸全部用 `mm / pt`，`@page { size: A4; margin: 12mm }`；
  - 条目 `break-inside: avoid`，章节标题 `break-after: avoid`；
  - 打印时给外链补上完整 URL；
  - 不使用 Element Plus，时间线竖线用伪元素画，避免组件内部结构干扰分页。
- 导出按钮会先 `await document.fonts.ready` 再 `window.print()`，防止首行用回退字体导致分页位置偏移。

### 5.4 已知的打印细节

- 部分浏览器默认关闭「背景图形」，`print-color-adjust: exact` 可以强制输出头部色块；若用户手动禁用，头部仍靠白字与边框保持结构（不保证观感）。
- 打印时应用外壳的 `height: 100vh` 会被 `tokens.scss` 里的 `@media print` 解除，否则整份文档可能只输出一屏。

---

## 6. 样式体系

所有屏幕态样式变量挂在 `.resume-page` 上，组件只允许 `var(--rp-*)`：

- 颜色：墨黑底 + **单一朱砂强调色**（`--rp-accent`），不再出现多套强调色；
- 字号：`--rp-fs-name / --rp-fs-chapter / --rp-fs-title / --rp-fs-body / --rp-fs-meta / --rp-fs-tag`；
- 间距：`--rp-1 … --rp-9`（4px 起步，8 基数）；
- 动效：`--rp-dur-1/2/3` + `--rp-ease`；
- 栅格：`--rp-content`（1180px）、`--rp-measure`（正文限宽约 38em）。

改风格只改 `tokens.scss`。纸面视图**完全不继承**这套 token，尺寸与颜色独立定义，避免 `clamp()`、`vw` 在纸张上换算错位。

---

## 7. 自测清单

```bash
npm run build          # 编译与产物检查
npm run dev            # 本地起服务
```

浏览器里逐项确认：

1. `/txtResume` 首屏 1 秒内出现姓名与三条指标，无 WebGL 也不空白；
2. 关闭浏览器 WebGL（或强制窄屏）后，时间轴变成 CSS 轴线 + 年份，内容不丢；
3. 系统开启「减少动效」后，无位移、无翻转动画、无计数动画；
4. 滚轮行为与原生滚动一致，没有被拦截；
5. 项目卡可用 Enter / Space 翻转；
6. `/resume/print` 版式与打印结果一致；
7. `Ctrl + P` 预览：出现的是传统双栏纸面，不是深色屏幕页；分页不切断条目。

用无头浏览器直接验证打印产物（需要本机 Edge）：

```powershell
& "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" `
  --headless=new --disable-gpu --no-pdf-header-footer `
  --print-to-pdf="$env:TEMP\resume.pdf" `
  --virtual-time-budget=9000 http://localhost:8088/txtResume
```

---

## 8. 已知限制与后续可做

- **3D 场景没有自动化断言**：机位、雾距、节点密度靠目视核对（可用无头 Edge + SwiftShader 截图跑一遍），参数集中在 `Timeline3D.js` 顶部。
- **两份模板的漂移风险**：目前靠「简历正文只写在 `resume.js`」约束；如果要更硬，可以加一条 vitest 断言，校验 `timeline` 每条在这两个视图中都被渲染。
- **未做**：主题切换（刻意不做，只用一套墨黑 + 朱砂）、多语言、PDF 服务端生成（当前只走浏览器打印管线）。
- 若后续要出「一键下载 PDF」而非调起打印对话框，需要引入无头浏览器渲染，属于另一套链路。
