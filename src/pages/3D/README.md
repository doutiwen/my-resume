# 3D 程序化城市模块（3D）

一个**零外部模型、零贴图**的程序化城市：从种子出发，程序生成地形、水系、路网、街区、地块、建筑、屋顶设备、植被、街道家具、桥梁与驳岸，再用 three.js WebGPU 渲染。
演示入口：`/3d`（路由由 `vite-plugin-pages` 生成，路径被统一转成小写）。

能力清单：地形高度场与河谷开挖、水位曲线、分级路网与横断面放样、交叉口补片、斑马线与停止线、路缘石、
街区台地与按路宽退线、用地性质与地块配色、建筑体量与 TSL 程序化立面、屋顶设备、行道树 / 公园树 / 路灯、
桥梁结构与驳岸、水流波纹 / 岸边泡沫 / 平面反射、昼夜光照与夜景窗光、选择性 Bloom + SMAA 后处理、
跟随视点的阴影对焦、GTAO 环境光遮蔽、建筑生长入场动画、
**低空物流网络（需求点 / 起降点选址 / AGL 空域栅格 / A* 避障航路 / 航路审批 / 机队仿真 / 覆盖与时效指标 / 网络拾取与问题定位 / 方案 A-B 对比 / 事件演练与整改 / 方案卡导出）**、
建筑拾取、图层开关、机位预设、距离 LOD、Worker 生成 + 主线程兜底、生成层单测。

---

## 1. 快速开始

```bash
npm run dev       # http://localhost:8088/3d（端口被占用时 Vite 自动顺延）
npm run build     # 生产构建（含独立 cityWorker chunk）
npm test          # 全量单测（当前 61 个文件 / 512 条）
npx vitest run src/pages/3D   # 只跑 3D 相关单测（37 条，含低空网络 / 事件 / 方案对比）
```

页面操作：

| 控件 | 作用 |
| --- | --- |
| 种子 | 换一个整数就得到一座新城，同一 (种子, tileId) 永远复现 |
| 时段 | 0–24 点，驱动太阳 / 月光方位、色温、曝光、雾色与天空；夜间点亮窗光与路灯 |
| 水面流动 | 开关波纹动画；关闭后场景回到按需渲染、静止停帧 |
| 水面反射 | 开关平面反射（半分辨率、约 20fps 更新） |
| 图层 | 建筑 / 屋顶设备 / 植被 / 路灯 / 桥梁，独立显隐 |
| 机位 | 总览 / 核心区 / 河道 / 天际线，平滑过渡，可被拖动中断 |
| 点击建筑 | 弹出信息卡：用地、层数 / 高度、体量原型、立面类型、是否地标 |
| 低空物流规划 | 底部入口进入低空模式：自动生成需求点、起降点与避障航路，给出覆盖率 / 时效 / 冲突 / 审批结果，并可仿真机队 |
| 离地高度 | 60 / 90 / 120m 三档；60m 下部分航路无法避障，会触发审批驳回 |
| 低空拾取 | 点击航路 / 起降点 / 需求点 / 禁飞区查看详情，悬停高亮并跟随鼠标提示 |
| 审批问题定位 | 点击控制台里的驳回 / 告警项，自动选中相关航路并推进镜头 |
| 方案槽 A/B | 保存当前网络，逐项对比覆盖率 / 时效 / 冲突 / 审批；跨种子或需求数不同会强警告 |
| 事件演练 | 临时禁飞区 / 临时限高区 / 起降点失效；自动重规划、影响 diff 与参数级整改建议 |
| 复制链接 | 生成带种子与低空参数的深链，打开后自动进入低空模式 |
| 导出方案卡 | 深色平面方案卡，2× 导出 2880×1800 PNG |

---

## 2. 目录结构

```
src/pages/3D/
├── index.vue                    页面入口：状态、生成编排、拾取、动画、LOD
├── components/
│   ├── ControlPanel.vue         左上面板：种子 / 时段 / 开关 / 图层 / 机位
│   ├── StatsHud.vue             右上统计：生成与渲染指标、用地图例、说明
│   ├── AirspaceConsole.vue      低空控制台：网络参数、指标、审批问题、方案槽、图层开关
│   ├── AirspaceDetail.vue       航路 / 起降点 / 需求点 / 禁飞区详情
│   ├── ScenarioCompare.vue      A/B 方案对比弹窗
│   └── PlanCardModal.vue        方案卡预览与 PNG 下载
└── common/
    ├── classes/
    │   └── Scene3D.js           场景壳：WebGPU/WebGL 双后端、天空、光照、相机、帧循环
    ├── analysis/                方案级分析：快照 / 对比口径 / 更优判定
    │   ├── scenario.js
    │   └── __tests__/
    ├── planCard.js              Canvas 2D 方案卡：底图 / 航路 / 指标 / 假设
    ├── lowAltitude/             低空域分析层：纯函数、零 three、可单测
    │   ├── demand.js            用地性质 × 面积 → 配送需求点
    │   ├── stationSiting.js     屋顶 / 绿地候选 + 贪心最大覆盖选址
    │   ├── airspace.js          AGL 空域栅格：建筑障碍、禁飞区、最近可用栅格
    │   ├── routePlanner.js      单层 A* + 禁止贴角 + string-pulling 平滑
    │   ├── approval.js          禁飞区 / 航路冲突 / 失败航路审批
    │   ├── metrics.js           覆盖率 / 时效 / P90 / 冲突 / 通过率
    │   ├── incidents.js         事件工厂 + 事件前后网络 diff
    │   ├── remedies.js          参数级整改候选评估
    │   ├── network.js           低空网络编排（唯一对外入口）
    │   ├── geo.js               OBB / 线段距离 / 圆判定
    │   └── __tests__/
    ├── data/
    │   ├── dataSource.js        生成管线装配（①~⑯ 步），唯一对外入口
    │   ├── providers/           可替换数据源：地形 / 水系 / 水位
    │   ├── terrainModifiers/    地形修改器链：挖河谷 / noop（真实 DEM 路径）
    │   ├── cityTransport.js     城市快照序列化 / 重建 / transfer 列表
    │   ├── cityWorkerClient.js  Worker 客户端：超时、兜底、销毁
    │   └── __tests__/
    ├── generator/               零 three.js 依赖的生成层（可整体进 Worker）
    │   ├── noise.js             FBM / 山脊噪声 / smoothstep / clamp
    │   ├── prng.js              mulberry32 + deriveSeed（禁止 Math.random）
    │   ├── polygon.js           面积 / 质心 / 等距与逐边退线
    │   ├── terrain.js           高度场、双线性采样、坡度、采样器工厂
    │   ├── hydrology.js         河道中心线、距离场、水位曲线（均带采样器工厂）
    │   ├── suitability.js       坡度 / 水面 / 边界可用区判定
    │   ├── roadNetwork.js       分级路网拓扑 + 跨河桥
    │   ├── roadTemplates.js     横断面模板与层色
    │   ├── elevation.js         节点高程统一 + 二维路网升维
    │   ├── intersections.js     交叉口凸包补片
    │   ├── blocks.js            街区（含每条边对应的道路宽度）
    │   ├── lots.js              街区递归二分 + 按路宽退线
    │   ├── landUse.js           用地性质分配（R/C/B/M/G）
    │   ├── buildings.js         建筑体量、立面变体、地标拔高
    │   ├── rooftops.js          屋顶设备落位
    │   ├── vegetation.js        行道树 / 公园树 / 路灯 + 建筑避让
    │   ├── bridges.js           桥墩 / 桥台 / 栏杆柱 / 驳岸
    │   └── __tests__/
    ├── render/                  渲染层：只消费 city 数据契约，不反过来算数据
    │   ├── TerrainMesh.js
    │   ├── WaterSurface.js      水面几何 + TSL 深浅 / 菲涅尔 / 高光 / 波纹 / 泡沫
    │   ├── WaterReflection.js   镜像相机 + 斜裁剪 + 半分辨率 RenderTarget
    │   ├── RoadMeshBuilder.js   横断面放样 + 车道标线节点图
    │   ├── BlockMeshBuilder.js  台面 / 侧壁 / 地块面（用地性质配色）
    │   ├── BuildingPrototypes.js 8 种体量原型
    │   ├── BuildingMesh.js      InstancedMesh + TSL 程序化立面
    │   ├── RooftopMesh.js       屋顶设备实例化（2 个批次）
    │   ├── TreeMesh.js          树干 / 树冠（2 个批次）
    │   ├── StreetLightMesh.js   合并刚体 + 1 个批次
    │   ├── BridgeMesh.js        桥面梁 / 桥台 / 桥墩 / 栏杆 / 驳岸
    │   ├── AirspaceOverlay.js   航路光带 / 起降点 / 需求点 / 禁飞区
    │   └── DroneFleet.js        实例化机队 + 航空灯闪烁
    └── worker/
        └── cityWorker.js        生成 Worker 入口（只发纯数据快照）
```

依赖方向是单向的：

```
index.vue → components
index.vue → render → (three/webgpu, three/tsl)
index.vue → lowAltitude → (generator/polygon, 纯数据)
index.vue → analysis/scenario ← components/AirspaceConsole、ScenarioCompare
index.vue → planCard → components/PlanCardModal
index.vue → data(cityWorkerClient / cityTransport / dataSource) → generator
generator 不 import 任何 three；lowAltitude / analysis 不 import 任何 three；render 不反向修改数据
```

---

## 3. 分层架构

```
┌──────────────────────────────────────────────────────────────┐
│ 页面层  index.vue                                             │
│ 状态机：生成 / 动画 / 图层 / LOD / 拾取 / 相机 / 时段          │
└───────────────┬──────────────────────────────┬───────────────┘
                │ props / v-model / emits      │ build(city)
┌───────────────▼──────────────┐  ┌────────────▼───────────────┐
│ 组件层 ControlPanel / StatsHud│  │ 渲染层 render/*             │
│ 纯展示，不碰 three            │  │ 场景壳 Scene3D（帧循环）    │
└──────────────────────────────┘  └────────────┬───────────────┘
                                               │ 只读 city 契约
┌──────────────────────────────────────────────▼───────────────┐
│ 数据层  cityWorkerClient → cityTransport(serialize/hydrate)   │
│         dataSource.providers / terrainModifiers               │
└──────────────────────────────┬───────────────────────────────┘
                               │ 纯函数调用
┌──────────────────────────────▼───────────────────────────────┐
│ 生成层  generator/*（零 three.js 依赖，可在 Worker 中运行）    │
└──────────────────────────────────────────────────────────────┘
```

三条硬约束：

1. **生成层零 three.js 依赖**。所有 `generator/*` 只用普通数组与 `Float32Array`，因此可以整体搬进 Worker；渲染层不允许反向调用生成函数。
2. **高程口径唯一**。地面高度只从 `terrain.sampleHeight` 取，坡度只从 `terrain.sampleSlope` 取；任何模块自己另算一套差分，都会和地形 / 选址对不上。
3. **随机只走 PRNG**。生成层禁止 `Math.random()`，统一 `createPrng(seed)` 与 `deriveSeed(seed, key)`，保证同种子逐位复现。

---

## 4. 数据契约（city）

`dataSource.generateTile()` 的返回值是渲染层唯一认得的契约。字段较多，按用途分组：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `seed / tileSeed / tileId` | number / number / string | 主种子、派生种子、分块标识 |
| `bounds / halfSize` | object / number | 世界范围；`halfSize=1000` 即 2km × 2km |
| `terrain` | object | `{ params, seed, heights, resolution, spacing, sampleHeight, sampleSlope, sampleSlopeDegrees, contains }` |
| `rivers` | array | 每条含 `centerline`（2D 折线）、`halfWidth / bankWidth / valleyWidth / depth / clearance`、`waterLevel.sampleLevel(t)` |
| `riverField` | object | 河道距离场：`dist / along / cell / resolution / halfSize` + `sampleDistance / sampleAlong` |
| `nodes / roads` | array | 路网节点与三维道路；道路含 `level / templateId / width / bridge / centerline` |
| `intersections` | array | 交叉口补片多边形 |
| `blocks` | array | 街区：`polygon / center / area / elevation / bedrockBottom / edgeWidths` |
| `lots` | array | 地块：`polygon / area / elevation / landUse / blockId` |
| `buildings` | array | 建筑：`center / rotation / width / depth / baseY / floors / height / prototype / facade / variantSeed / tint / landmark / lotId` |
| `rooftopProps` | array | 屋顶设备：`kind / center / baseY / width / height / depth / rotation / tint` |
| `vegetation` | object | `{ trees, lights }`，记录落位、尺寸、朝向、色相 |
| `bridges` | object | `{ decks, piers, posts, abutments, revetments, stats }` |
| `stats` | object | 生成统计、用地构成、各类构件数量 |
| `providers` | object | 本次使用的实现 id 与 `notes`（真实项目做法说明） |

坐标与单位约定：

- 世界为右手系局部平面：`x / z` 为水平米制坐标，`y` 向上，单位全部是米。
- 颜色：生成层里的 `tint` 是 **sRGB 0~1**；渲染层用 `Color.convertSRGBToLinear()` 转线性后再进实例属性。
- 角度：`rotation` 是绕 Y 轴的弧度；约定"局部 +X 对齐某条边/道路切线"，`atan2(-z, x)` 得到该朝向。
- 面片绕序：多边形统一逆时针（`ensureCounterClockwise`），渲染层对无法保证绕序的层使用 `DoubleSide`。

---

## 5. 生成管线（dataSource ①~⑯）

| 步 | 模块 | 产出 / 关键决策 |
| --- | --- | --- |
| ① | `waterwayProcedural` | 河道中心线：低频正弦 + 噪声，东西向穿过场地 |
| ② | `terrainProcedural` | 512×512 高度场：西高东低坡降 + 南北山体 + FBM/山脊 |
| ③ | `terrainModifiers` | 挖河谷（真实 DEM 路径挂 `noop`），产出河床与距离场 |
| ④ | `waterLevelDerived` | 沿程水位曲线，单调不升，保证"水不往高处流" |
| ⑤ | `suitability` | 坡度 / 水面 / 边界判定：能不能放路、能不能盖楼 |
| ⑥ | `roadNetwork` | 带抖动的网格拓扑；跨水边直接丢弃，另沿纵线补跨河桥 |
| ⑦ | `elevation` | 节点高程统一 + 邻域平滑 + 钳制不埋地；二维边升维成三维折线 |
| ⑧ | `intersections` | 交叉口边缘角点凸包 + 扇形三角化，补掉路口空洞 |
| ⑨ | `blocks` | 四条边都存在的格子成为街区；记录每条边对应的道路宽度 |
| ⑩ | `lots` | 街区内递归二分；按"每条边界道路半宽 + 3m"逐边退线 |
| ⑪ | `landUse` | 中心度 + 公园噪声 + 河岸绿带 + 面积偏置，加权抽样 R/C/B/M/G |
| ⑫ | `buildings` | OBB 落位、覆盖率、层数量化；绿地跳过，按用途偏置层数 |
| ⑬ | `boostLandmarks` | 从已生成高楼里挑 4 栋拔高，按邻域最高 × 支配系数定高 |
| ⑭ | `rooftops` | 空调 / 水箱 / 机房，贴在真实屋面上，非建筑占位 |
| ⑮ | `vegetation` | 行道树（9m 株距、路口避让、建筑避让）、公园树、路灯（32m 交错） |
| ⑯ | `bridges` | 桥面 6m 重采样、水面内 28m 布墩、两岸桥台、全桥栏杆、沿河驳岸 |

每个模块头部注释都写了三件事：**为什么这样做、权宜与真实做法各是什么、有哪些已知取舍**。改参数前先读注释，避免把经过实测的数值当默认值随手改掉。

---

## 6. Worker 生成与数据重建

### 6.1 为什么不能直接 `postMessage(city)`

`city.terrain / riverField / river.waterLevel` 都带闭包采样函数（`sampleHeight / sampleDistance / sampleLevel`），
结构化克隆无法传函数，直接发会抛 `DataCloneError`。

### 6.2 方案：只传数据，主线程重建采样器

```
Worker                                     主线程
createCityDataSource(seed)                  cityWorkerClient.generateCity()
  └ generateTile(tileId)                      └ 收到 payload
      └ serializeCity(city)                       └ hydrateCity(payload)
          · terrain 只留 params/seed/heights          · createTerrainField()
          · riverField 只留栅格数组                   · createRiverField()
          · waterLevel 只留 levels 表                 · createWaterLevelProfile()
          · suitability 丢弃                          · 重建采样函数
          · postMessage(payload, transfer)
```

关键点：

- `createTerrainField / createRiverField / createWaterLevelProfile` 是"数据 + 采样逻辑"的工厂，
  Worker 与主线程共用同一份实现，所以两边采样结果**逐位一致**（单测断言 `toBe`，不是近似）。
- 三块大数组（高度场 1MB、距离场两张各 1MB）走 transfer 零拷贝；快照是一次性的，转移后 Worker 侧数组失效也无妨。
- `suitability` 只在生成期给路网用，渲染与交互没有消费者，因此不传出。
- Worker 创建失败 / 运行报错 / 20s 超时都会自动回退主线程同步生成（`console.warn` 有且只有一条）。
- 页面卸载调用 `disposeCityWorker()`，避免后台线程残留。

### 6.3 协议

```js
// 主 → Worker
{ id, seed, tileId, options }
// Worker → 主
{ id, ok: true, payload }
{ id, ok: false, error }
```

---

## 7. 渲染层

### 7.1 批次与 drawcall 预算

| 渲染类 | 几何来源 | 批次 / drawcall |
| --- | --- | --- |
| `TerrainMesh` | 单张 512×512 高度场 | 1 |
| `WaterSurface` | 沿河中心线放样，横截面 9 采样点 | 1 / 河道 |
| `RoadMeshBuilder` | 按横断面"层类型"合批 | 约 7（人行道 / 绿化带 / 车道 / 分隔带 / 路口 / 路缘石 / 斑马线） |
| `BlockMeshBuilder` | 台面 / 侧壁 / 地块面各合一个 | 3 |
| `BuildingMesh` | 8 种原型，每原型一个 InstancedMesh | 8 |
| `RooftopMesh` | box / cylinder 两类 | 2 |
| `TreeMesh` | 树干 / 树冠 | 2 |
| `StreetLightMesh` | 杆 + 臂 + 灯头 + 底座合并刚体 | 1 |
| `BridgeMesh` | 混凝土静态 / 金属静态 / 桥墩 / 立柱 / 驳岸 | 5 |

主视图场景约 32–37 个 drawcall，约 150 万三角形；反射开启时每 50ms 额外渲一遍半分辨率场景。
HUD 的 DrawCall 是整条管线口径：GTAO、Bloom 多级降采样与 SMAA 会再加约 60 个全屏 pass，
因此开启后处理时读数约 90–100，属于预期。

### 7.2 实例化与逐实例数据

建筑、屋顶、树、路灯、桥墩、栏杆柱都走 `InstancedMesh`，逐实例差异放 `InstancedBufferAttribute`：

| 属性 | 用途 |
| --- | --- |
| `instanceTint` | 立面基色 / 树冠色 / 设备色（已转线性） |
| `instancePose` | 建筑中心 X、底面 Y、中心 Z（立面坐标反推） |
| `instanceStyle` | 变体种子、立面变体编号、窗距抖动系数 |

写实例矩阵后必须 `computeBoundingSphere()`，否则视锥剔除按"单位盒"判断，相机一动整批实例会被裁掉。

### 7.3 TSL 节点图

项目统一使用 `three/webgpu` 的 Node 材质：

- `MeshStandardNodeMaterial`：地形、道路、街区、建筑、屋顶、树、路灯、桥梁
- `MeshBasicNodeMaterial`：水面（自算菲涅尔与高光，不参与光照）
- 颜色 / 透明度通过 `material.colorNode` / `opacityNode` 接节点表达式，不写 GLSL。
- `THREE.Color` 不能直接参与节点运算，必须先 `vec3(color.r, color.g, color.b)`。
- 高频率图案（窗格、车道线、铺装缝、地表颗粒、泡沫）统一用 `fwidth` 估计像素足迹，远处淡出，避免摩尔纹与闪烁。
- `smoothstep` 的 `edge0` 必须小于 `edge1`；需要反向过渡时用 `smoothstep(a, b, x).oneMinus()`。

### 7.4 按需渲染与帧循环

`Scene3D` 默认**静止停帧**：只有相机变化、`invalidate()` 或持续动画时才渲染。

- 水面动画由页面侧 rAF 驱动，30fps 节流，调用 `waterSurface.advance(elapsed)` + `invalidate()`。
- 建筑入场动画由独立的短生命周期 rAF 驱动，约 1.8s 后自行停止；两者同时开启时共用按需渲染。
- 动画期间 `setContinuous(true)` 保持帧循环；关闭动画后补一帧再停。
- 反射通过 `addBeforeRender(callback)` 挂在主渲染之前，保证贴图与相机同帧。
- 机位过渡用 `moveCamera()` 内置三次缓动，不额外引入 TWEEN；用户一拖动立即中断过渡。

---

## 8. 关键实现专题

### 8.1 地形与高程

- 高度场只暴露 `sampleHeight / sampleSlope`，任何模块不得另算差分。
- 节点高程先按地形初值 + 平滑，再钳到"地面 + 抬升量"，保证路面只填方不下沉。
- 台地高程取四角路面均值再钳挡土墙高度，坡地开发用"挖填结合"而不是整体削平。

### 8.2 路网与横断面

- 路网是带抖动的网格：节点按 `(i, j)` 组织，边只连相邻下标，街区判定退化成"四条边都存在"。
- 道路按 `roadTemplates` 的横断面模板逐层放样：人行道 / 绿化带 / 车道 / 分隔带各自出几何、各自抬高 15cm 形成路缘石。
- 车道标线不贴图，由横断面坐标在着色器里按车道数等分计算；主干路 13m 四车道与支路 7m 两车道共用同一份节点图。
- 交叉口用凸包补片、扇形三角化，补片下沉 2cm，避免与路面共面闪烁。
- 路缘石的 15cm 立面单独合到 `curb` 批次（混凝土色），与顶面分层；低侧不再重复生成零高度墙，省掉一批退化三角形。
- 斑马线与停止线由"道路端点 + 路口多边形沿道路方向的支撑距离"定位：每个来向一组 5 条 0.45m 条纹，
  抬高 2cm 防共面；停止线在斑马线外侧 1m，只画来车方向的半幅车行道。
  四岔路口因此天然得到四条斑马线，不需要按路口去重。

### 8.3 地块退线与用地

- 街区边界就是道路中心线，所以每条边要退"该道路半宽 + 3m"。
  早期统一退 3m 会把建筑推进人行道（实测 304 棵树长在楼里），后用
  `insetPolygonPerEdge`（偏置直线求交）修正；退线后再按 550 ㎡ 上限递归二分。
- 用地性质是加权抽样而非硬分界：中心度决定商业/办公权重，低频噪声形成成片公园，河岸提高绿地权重，大地块偏工业。
- 绿地地块不建房（先于"闲置"判定），地块面按用地色上色，颜色与 HUD 图例同源。

### 8.4 建筑体量与立面

- 体量：地块最长边定朝向，做定向包围盒，逐步收缩到完全落入地块；最小面宽 6m（沿街小店/联排的真实下限）。
- 层数：中心度 × 噪声团块 × 地块面积偏置 × 用途偏置，量化到层高 3.2m 的整数倍。
- 立面全部在 TSL 里按**世界坐标**算窗格：建筑是绕 Y 旋转且非均匀缩放的，用 UV 会把窗格拉成长条。
- 三种变体：玻璃幕墙 / 横条窗 / 点窗；首层通宽橱窗；逐窗哈希做 ±20% 亮度抖动；远景按 `fwidth` 淡出成平均覆盖率。

### 8.5 植被与街具

- 行道树沿人行道靠路缘石一侧、9m 株距两侧对植；路口避让按"两端节点上最宽道路"计算，避免支路的树长进主干路路口。
- 建筑避让用 OBB + 40m 均匀网格，被建筑占住的树位直接跳过（宁断一截，不穿墙）。
- 公园树只在绿地地块内做抖动网格撒点；路灯 32m 间距两侧交错、灯臂朝车道。

### 8.6 桥梁与驳岸

- 桥面按 6m 重采样；水面内 28m 布桥墩，墩底埋入河床 1.5m、墩顶留 0.9m 梁高；两岸各一座桥台；全桥两侧 2.6m 布栏杆柱。
- 横杆用"竖带"而不是圆管：7km 桥梁按管放样顶点会翻十倍，而栏杆在画面里只有一两像素。
- 驳岸沿水边两侧各放一条石砌带，顶高于常水位 0.6m、底低于常水位 2m，给河道一条明确边线。

### 8.7 水面：几何、波纹、泡沫、反射

- 水面是沿中心线放样的**带状 Mesh**，每个横截面 9 个采样点：只有左右两点时，水深在整条河宽上只是两岸值的线性插值，泡沫会铺满全河（实测出现过网格状白纹）。
- 着色四件套：深浅渐变（顶点水深）、菲涅尔、太阳高光、岸线淡出；P12 增加两组不同速度/方向的正弦波做流动波纹，以及浅水带的漂移泡沫。
- 平面反射：把相机沿水面镜像，斜近裁剪面裁掉水下几何，渲进半分辨率 `RenderTarget`，水面按 `screenUV` 采样并按菲涅尔权重混入。
- 已知近似：河道有约 4% 纵向坡降，镜面取全河平均水位，上下游端会有米级偏差。

### 8.8 环境、时段与后处理

- 天空是一个跟随相机的大球穹顶，用 TSL 渐变节点按 `nightFactor` 在昼夜两套颜色之间连续混合；
  Canvas 等距柱状贴图只保留给 PMREM 环境光，不再当背景（背景贴图无法平滑入夜）。
- `setTimeOfDay(hour)` 覆盖 0–24 点：太阳高度决定昼夜系数，夜间平行光插值到固定月光方位，
  避免太阳弧线走到地平线以下、光从地底往上打；天空与 PMREM 都不重建，拖滑杆不卡。
- 夜间窗光：建筑立面用独立哈希决定每扇窗的亮灭（约 44% 点亮），首层橱窗常亮；
  玻璃幕墙偏冷白、住宅偏暖黄，全部走 `emissiveNode`，白天系数为 0 时完全关闭。
- 路灯不放假点光源：灯头顶点在几何合并前打 `aLamp` 标记，材质只让这部分顶点自发光。
- 后处理：`RenderPipeline` + `pass` → 选择性 `bloom`（只吃 MRT 的 emissive 通道）→ 暗角 → `smaa`。
  只让窗光、路灯这类自发光进泛光，白天画面不会被整体糊亮。
- 低角度偏橙、正午偏暖白；雾色在黄昏色、白昼色与夜间冷色之间按太阳高度插值。

### 8.9 交互

- **拾取**：射线只打建筑批次的 `InstancedMesh`，命中后用 `instanceId` 从 `mesh.userData.buildings` 取记录；点击位移超过 5px 视为拖动，不弹卡。
- **图层与 LOD**：用户开关与距离 LOD 共同决定 `object3d.visible`；屋顶 900m、树 1800m、路灯 2400m 外自动隐藏。
- **移动端降级**：宽度 <768px 时像素比 1.25、阴影 1024、默认关水面动画；<900px 隐藏统计面板并收窄控制面板。

### 8.10 近景阴影与环境光遮蔽

- 阴影相机跟随视点：正交范围随视距在 240–1300m 之间收放。总览时范围大、精度低；
  核心区 / 河道机位自动收紧，2048 贴图的纹素从约 1.2m 降到约 0.3m。
- 对焦点按纹素尺寸吸附，相机平移时阴影边缘不会"游泳"；normalBias 随纹素自适应
  （`max(0.35, texel × 1.8)`），避免细纹素下阴影浮离物体。
- 机位过渡不走 OrbitControls 的 change 事件，`updateCameraMove` 里手动对焦，
  否则预设切换完成后阴影还停在旧位置。
- GTAO 用半分辨率，输入是 MRT 的 normal 通道（仅靠深度重建法线会在楼体边缘出噪点）。
  AO 只压场景本身、不压 Bloom，否则窗光会在墙角被一起吃掉。

### 8.11 生成动画

- 生成完成后不直接呈现最终形态：建筑从地面升起，按到城市中心的距离错峰 0–0.5s，
  单体持续 1.3s，`easeInOutCubic`；横向同时从 82% 展开到 100%，避免"纸片升起"。
- 动画只重写 `InstancedMesh` 的实例矩阵，不重建几何、不动数据契约：
  阴影、拾取、LOD 都自动跟着楼体走。
- 屋顶设备在楼体升完前强制隐藏，结束后按图层与距离恢复，避免悬在半空。
- 用独立的短生命周期 rAF 驱动，结束后自动把帧循环交还给按需渲染；与水面动画互不冲突。

---

## 9. 性能与实测指标

种子 `20261208` 的参考数据（换种子会变化）：

| 指标 | 数值 |
| --- | --- |
| 地形顶点 | 262,144 |
| 路网节点 / 道路段 / 跨河桥 / 交叉口 | 361 / 212 / 19 / 124 |
| 街区 / 地块 / 建筑 | 66 / 1,004 / 660 |
| 用地构成（按地块数） | R 37% / C 18% / B 18% / M 9% / G 18% |
| 行道树 / 公园树 / 路灯 | 2,774 / 790 / 391 |
| 桥墩 / 栏杆柱 / 桥台 / 驳岸段 | 112 / 5,546 / 38 / 286 |
| 屋顶设备 | 约 1,273 |
| 最高楼 / 平均层数 / 地标 | 202m / 10.2 层 / 4 |
| 三角形 / drawcall | 约 150 万 / 场景 32–37，整条管线约 90–100 |
| 生成耗时 | 约 110–305ms（机器相关，Worker 执行） |

性能手段：合批与实例化、距离 LOD、按需渲染、反射半分辨率 + 50ms 节流 + 关阴影自动更新、移动端降级。
新增渲染层时先算"会多几个 drawcall、多多少三角形"，再决定是否实例化或合批。

---

## 10. 测试与验收

### 10.1 自动化测试

| 文件 | 覆盖点 |
| --- | --- |
| `generator/__tests__/landUse.spec.js` | 用地代码合法、数量与比例自洽、同种子复现、绿地不建房 |
| `generator/__tests__/vegetation.spec.js` | 树在人行道带内、树穿墙为 0、桥面不种树、公园树在绿地内、确定性 |
| `generator/__tests__/bridges.spec.js` | 桥墩只在水面内且不穿桥面、桥台在岸上、栏杆偏移一致、驳岸顶底关系 |
| `data/__tests__/cityTransport.spec.js` | 快照无函数、重建采样逐位一致、统计一致、transfer 三个缓冲 |
| `lowAltitude/__tests__/network.spec.js` | 需求 / 起降点 / 航路 / 禁飞区 / 审批输出、同输入复现、通过航路不穿越禁飞区、首尾坪面高度、低高度层可复现 |
| `lowAltitude/__tests__/incidents.spec.js` | 事件位置可复现、事件不抹需求、失效站点剔除、限高区只约束低层、diff 分类、整改建议可复现且有改善 |
| `analysis/__tests__/scenario.spec.js` | 快照固化不随网络变化、更优方向、跨种子 / 需求口径警告、审批结论排序、差值格式化 |

### 10.2 人工验收清单

1. 河道机位：水面映出楼体与桥，波纹让倒影轻微晃动
2. 水面反射开关：关掉倒影消失、开启恢复，切换无闪烁
3. 时段 8 / 15 / 17 点：光照方向、色温、影子与水高光位置变化
4. 图层逐个开关、机位四个预设：无残留、过渡可被拖动中断
5. 点击建筑：卡片字段与画面一致；拖动旋转不弹卡
6. 换种子：生成期间仍可拖动（Worker 生效），无旧建筑残留
7. 窄屏：统计面板收起、控制面板收窄
8. 核心区机位：路口斑马线与停止线清晰，楼根有接触阴影，阴影边缘不抖
9. 机位在总览与核心区之间切换：阴影范围跟随收放，无残留或断层
10. 换种子：城市从中心向外生长约 1.8s，屋顶设备在楼体之后出现，无悬浮构件
11. 低空模式：默认 90m 审批通过，覆盖率 / 时效与控制台指标一致
12. 切到 60m：出现驳回航路，审批状态变为「审批驳回」且问题列表可读
13. 低空图层：航路 / 起降点 / 无人机 / 禁飞区 / 需求点可独立显隐
14. 点击航路 / 起降点 / 需求点：详情面板字段与画面一致；点审批问题能定位到相关航路
15. 方案槽：保存 A / B 后继续调参，已存摘要不变；对比弹窗能指出哪边更优
16. 跨种子或改需求数再存 B：对比出现「不可比」错误警告，但表格仍可读
17. 复制链接：新标签页打开后自动进入低空模式，种子与三项参数一致
18. 导出方案卡：预览为深色平面图，下载 PNG 为 2880×1800，文字不重叠
19. 事件演练：临时禁飞区注入后航路自动改线，覆盖率不变、无驳回，提示「已自动绕行」
20. 起降点失效：事件影响显示改线与时效损失，整改建议给出「起降点 +1」
21. 应用整改：A/B 两槽为空时自动写入事件后 / 整改后并打开对比，B 的时效更优
22. 结束演练：恢复常态网络，事件按钮与方案槽都保留
23. 临时限高区：90m 时覆盖率下降、给出「90 → 120m」建议；应用后覆盖恢复但时效变差，收益用红绿分色

---

## 11. 扩展指南

### 11.1 接入真实数据（双轨切换）

`createCityDataSource({ terrainProvider, waterwayProvider, waterLevelProvider, terrainModifiers })`
接受任意实现，只要满足：

- `terrainProvider.getHeightField()` 返回 `{ heights, resolution, halfSize, spacing }`
- 真实 DEM 自带河谷时，`terrainModifiers` 挂 `noop`
- `waterwayProvider.getWaterways()` 返回河中心线与宽度
- `waterLevelProvider.getLevelProfile()` 返回沿程水位采样表

上层渲染、交互、Worker 协议都不用改。

### 11.2 新增一个渲染层

1. `generator/` 产出纯数据（必要时加 `dataSource` 步骤并扩 `stats`）
2. `render/` 新建类，约定 `build(city)` 返回 `Group`、`dispose()` 释放几何与材质
3. `index.vue` 的生成 / 释放 / 统计 / 图层开关四处接线
4. 若数据需要过 Worker，同步更新 `cityTransport.serializeCity` 与单测

### 11.3 分块调度

`generateCity({ seed, tileId })` 已按 `tileId` 派生种子，`generateTile({ tileId, halfSize })` 支持任意分块。
落地还需要：世界坐标偏移、邻块接缝（路网 / 河道跨块）、加载优先级与卸载策略。

### 11.4 调参入口

- 城市尺度与细分：`DEFAULT_CITY_OPTIONS`（`halfSize / resolution`）
- 路网：`DEFAULT_ROAD_PARAMS`、`ROAD_TEMPLATES`
- 地块：`DEFAULT_LOT_PARAMS`（`maxLotArea / setback`）
- 用地：`DEFAULT_LAND_USE_PARAMS`
- 建筑：`DEFAULT_BUILDING_PARAMS`、`DEFAULT_LANDMARK_PARAMS`
- 植被 / 桥梁 / 水位：各自的 `DEFAULT_*_PARAMS`

---

## 12. 已知限制与后续方向

| 限制 | 说明 / 方向 |
| --- | --- |
| 单块城市 | 只有 `tile-0`；分块调度需处理坐标偏移与跨块接缝 |
| 反射单镜面 | 河道 4% 坡降导致上下游端米级偏差；可做按河段多镜面 |
| 无折射 | 水下扭曲、岸边折射缺失 |
| 夜景靠自发光 | 窗光与路灯只做 emissive + Bloom，没有真实灯光照明、光锥与地面光斑 |
| 阴影单级 | 跟随视点是单张 2048 阴影图，远景楼群精度有限；未做 CSM 级联 |
| LOD 按距离 | 未按屏幕占比；远景细节切换可能有轻微跳变 |
| 无车流 / 行人 | 道路已带车道数据，可沿车道层做实例化车流 |
| 低空为规划级 | 需求用用地性质代理，噪声 / 风险未建模，无排队、换电与天气；阈值是示意值 |
| 事件单次 | 没有事件队列、持续时长与恢复过程；整改只做参数级候选 |
| 单层航路 | 只做单层 AGL A*；多高度层、垂直走廊、按时间窗的动态改航未做 |
| 同站共线不计冲突 | 现实靠时间间隔或高度层分离，第一版用同站豁免 |
| 自动化视觉回归缺失 | WebGPU 画面在无头环境截不到像素，目前只能靠运行时探针 + 人工验收 |

---

## 13. 变更记录

| 批次 | 内容 | 提交 |
| --- | --- | --- |
| 1–9 | 场景壳、地形水系、路网、街区台地、地块建筑、立面、屋顶设备 | `36d53ac` |
| 10 | 用地性质与地块配色 | `2135360` |
| 11 | 植被与街具（行道树 / 公园树 / 路灯） | `c9000b6` |
| 修复 | 地块按边界道路半宽退线 | `71a8076` |
| 修复 | 地块细分密度补偿（建筑恢复 660 栋） | `2b4ba55` |
| 12 | 桥梁结构与河道驳岸 | `0db1ab6` |
| 13 | 水面流动 / 岸边泡沫 / 时段光照 | `9a29c7a` |
| 14 | 交互 UI、建筑拾取、机位预设、LOD 与降级 | `954041a` |
| 后续 | 生成迁移 Worker、水面平面反射 | `ed1e6a1` |
| 收尾 | 清理遗留工具、补生成层单测 | `9f2217e` |
| 15 | 低空物流网络 MVP、航路审批与可解释交互 | `0a247ce` |
| 16 | 方案对比、URL 分享与方案卡 | `299b691` |
| 17 | 事件演练与整改闭环 | `96a7c14` |
| 18 | 临时限高区事件与升高度整改 | `a27e01a` |

---

## 14. 约定与踩坑清单

1. **不要用 UV 算世界尺度的图案**。建筑、道路都是非均匀缩放 / 旋转过的，窗格与标线必须用世界坐标。
2. **实例矩阵写完必须重算包围球**，否则整批实例会被错误剔除。
3. **合并几何前统一属性**：条带只有 `position`，箱体要 `deleteAttribute('uv'/'normal')`，合并后再 `computeVertexNormals()`。
4. **透明水面不写深度**（`depthWrite:false`），渲染顺序排在所有不透明物体之后。
5. **修改数据契约要同步 Worker**：`serializeCity / hydrateCity / collectTransferables` 与 `cityTransport.spec.js` 是同一份契约的三个落点。
6. **生成层不许出现 three.js 类型**，否则 Worker 迁移会立刻退化。
7. **新增高频率图案一律配 `fwidth` 淡出**，否则远景一定闪。
8. **参数改动先看模块头部注释**。很多数值（28m 跨径、9m 株距、550 ㎡ 地块上限、0.55 岸线外扩）是实测调出来的，不是随手写的默认值。
9. **注释写"为什么"，不写"做了什么"**。代码能表达做了什么，注释只该保留决策理由与踩过的坑。

---

## 15. 低空物流网络（规划级仿真）

### 15.1 定位与闭环

这不是"无人机飞一飞"的演示，而是一条规划审批闭环：

**需求点 → 起降点选址 → AGL 避障航路 → 审批（禁飞区 / 冲突 / 失败航路）→ 机队仿真 → 指标**

在闭环之上还支持事件演练：**临时禁飞区 / 临时限高区 / 起降点失效 → 重规划 → 影响 diff → 整改建议 → 一键应用 → A/B 对比**。

- **需求**：用地性质 × 地块面积代理配送需求（C > B > R），按 250m 网格分散取点。
- **设施**：屋顶（占地 ≥160㎡ 且低于航路高度）与公园绿地（≥300㎡）作为候选，贪心最大覆盖选点，站间距 ≥260m。
- **空域**：离地高度 60 / 90 / 120m 的二维栅格；建筑顶面进入飞行带则按外扩 10m 的占地标记障碍；地标周边生成圆形禁飞区。
- **航路**：八邻域 A*，禁止贴角斜穿；string-pulling 去锯齿；三维化为「坪面 → 航路高度 → 水平航路 → 地面」。
- **审批**：禁飞区穿越、不同起降点之间的航段冲突（<25m）、无法生成航路的航线。
- **指标**：覆盖率、平均 / P90 时效、冲突数、审批通过率。

### 15.2 为什么用 AGL（离地高度）

这座城有 40m 的城区与 296m 的山体。固定海拔会让航路在坡地上贴地飞行，甚至钻进山体；
AGL 让航路始终离地 90m，地形只影响航路高度，不影响可飞性。

### 15.3 模块与渲染

| 模块 | 职责 |
| --- | --- |
| `lowAltitude/demand.js` | 需求点与空间分散 |
| `lowAltitude/stationSiting.js` | 屋顶 / 绿地候选 + 贪心最大覆盖 |
| `lowAltitude/airspace.js` | AGL 栅格、建筑障碍、禁飞区、最近可用栅格 |
| `lowAltitude/routePlanner.js` | A*、禁止贴角、平滑、三维化 |
| `lowAltitude/approval.js` | 禁飞区 / 冲突 / 失败航路 |
| `lowAltitude/metrics.js` | 覆盖 / 时效 / 冲突 / 通过率 |
| `lowAltitude/incidents.js` | 事件工厂（临时禁飞区 / 临时限高区 / 起降点失效）与事件前后网络 diff |
| `lowAltitude/remedies.js` | 参数级整改候选：换高度、加站、协调空域半径 |
| `render/AirspaceOverlay.js` | 航路光带（3 批）、起降点、需求点、禁飞区；合并后靠逐顶点 id 反查身份 |
| `render/DroneFleet.js` | 实例化机队 + 逐实例航空灯闪烁 |
| `components/AirspaceDetail.vue` | 航路 / 起降点 / 需求点 / 禁飞区详情面板 |
| `analysis/scenario.js` | 方案快照、对比指标口径、更优判定、不可比警告 |
| `planCard.js` | Canvas 2D 方案卡：底图 / 航路 / 指标 / 假设，2× 导出 |
| `components/ScenarioCompare.vue` | A/B 对比弹窗 |
| `components/PlanCardModal.vue` | 方案卡预览与 PNG 下载 |

### 15.4 操作与实测

- 底部「低空物流规划」进入；起降点 2/3/4、离地高度 60/90/120m、需求点 16/24/32 可调。
- 点击航路 / 起降点 / 需求点 / 禁飞区圆环查看详情；悬停有白色高亮与鼠标提示。
- 控制台的驳回 / 告警项可点击：自动选中相关航路并推进镜头；无路径的驳回会定位到对应需求点。
- 调参即重算：想留住的版本先存进方案槽，否则下一次点选就被新结果覆盖。
- 「复制链接」生成带种子与三项参数的深链，打开后自动进入低空模式；「导出方案卡」把当前方案重绘成 PNG。
- 「事件演练」可注入临时禁飞区、临时限高区或起降点失效：网络带约束重算，展示改线 / 状态变化与指标差。
- 临时禁飞区会被自动绕行吸收；临时限高区会建议升到 120m 换取覆盖；起降点失效会给出「起降点 +1」等参数级整改建议。
- 默认 90m、3 站：20 个需求点全部可飞，覆盖率 100%，平均时效 2.8min，审批通过。
- 切到 60m：2 条航路无法避障，覆盖率 88%，审批驳回并列出原因。
- 网络计算约 20–300ms（主线程）；机队仿真独立 rAF，退出低空模式后回到按需渲染。

### 15.5 方案对比、分享与方案卡

- **方案槽**：控制台把当前网络存为 A / B。快照在点击时固化指标与参数，之后调参、重新规划都不会覆盖已存方案；快照保留 network 引用（当前方案卡导出的是实时网络），但不复制航路点。槽摘要取网络实际站数与需求数，和对比表口径一致。
- **对比口径**：覆盖率、平均 / P90 时效、冲突数、驳回数、通过率、站数、需求数、审批结论。`analysis/scenario.js` 用 `direction` 与浮点容忍度判定「更优」；差值里的百分比一律是**百分点（pt）**，不是相对变化。
- **不可比警告**：跨城市种子、需求点数量不同会让覆盖率与通过率失去可比性，标记为错误级警告但**仍允许对比**；起降点 / 高度不同是本次对比的自变量，只做提示。
- **URL 分享**：`/3d?seed=…&mode=airspace&agl=…&stations=…&demand=…`。只带参数不带结果，由确定性管线重算；参数走白名单校验，非法值直接忽略。打开链接时先生成城市，再自动进入低空模式。
- **方案卡**：`common/planCard.js` 用 Canvas 2D 按 1440×900 版式平面重绘（路网 / 河流 / 街区、航路、起降点、需求点、禁飞区、指标、参数、审批问题、假设），2× 导出 2880×1800 PNG。
- **为什么不做三维截图**：截图受机位、时段、后处理与设备像素比影响，换台机器就是另一张图，而且航路常被楼体遮挡。平面重绘稳定、可读，也能把审批问题一起带走。
- 第一批只做单方案卡，不做对比卡、PDF 或后端存档。

### 15.6 事件演练与整改

- **事件只改输入**：临时禁飞区、临时限高区与失效起降点都作为 `incidents` 参数进入 `createLowAltitudeNetwork`，不另写一套仿真；事件前后口径一致，diff 才可信。
- **临时禁飞区**：放在最长航路中段，且与所有需求 / 起降点保持「半径 + 40m」余量。事件区**不参与需求过滤**——需求不会因为临时管制而消失，只会绕行或变成不可达。
- **临时限高区**：覆盖权重最高的需求点，`maxAGL = 90`。90m 及以下该点不可达；升到 120m 后区域失效、覆盖恢复。收益是覆盖率 +6pt，代价是平均 / P90 +0.3min，整改卡用红绿分色展示这笔权衡。
- **起降点失效**：选服务航路最多的站，建网时剔除；剩余航路重新分配，冲突与指标同步重算。
- **影响 diff**：按 `demandId` 对齐，优先级为「状态变化 > 改线 > 不变」，同时给出覆盖率 / 平均 / P90 / 驳回差。
- **整改建议**：候选只试相邻高度层、+1 站、临时空域半径 90 / 60m；每个候选完整重算一次网络，只保留严格改善的结果（少驳回、多覆盖、或覆盖不降且更快）。
- **一键应用**：应用后若 A / B 两槽都空，自动写入 A = 事件后、B = 整改后并打开对比，直接回答「整改有没有用」；任一槽被占用则不碰用户方案。
- **实测**：临时禁飞区 120m → 3 条改线、17 条不变，覆盖率保持 100%，无需参数整改；临时限高区 90m → 1 条驳回、覆盖率 94%，建议升 120m，整改后覆盖 100% 但平均 / P90 +0.3min；起降点 S1 失效 → 11 条改线，平均 +0.6min、P90 +1.2min，建议起降点 3→4，整改后平均 -0.1min、P90 -0.1min。

### 15.7 已知边界

- 规划级仿真，不是空管系统：阈值、禁飞区、噪声 / 风险都是示意值。
- 需求是代理数据；没有订单、人口、地价、产权。
- 单高度层；没有多高度层、垂直走廊、按时间窗的动态改航、排队与换电。
- 同一起降点共线航段不计冲突（现实靠时间或高度分离）。
- 事件是单次、确定性的：没有事件队列、持续时长与恢复过程。
- 限高区只约束巡航高度层，未校验末段垂直下降是否会重新进入限制区。
- 整改只做参数级候选，不做航线局部重规划或起降点迁移。
