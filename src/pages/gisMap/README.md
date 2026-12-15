# GIS 地图模块（gisMap）

把一个真实项目里的 ArcGIS JS 地图模块，重构成**渲染引擎无关**的地图内核 + 挂件 + 工具 + 零依赖空间分析引擎。
演示入口：`/gisMap`（首页太阳系的「木星」进入）。

能力清单：34 个省级面分级设色（测地面积）、要素拾取与选中高亮、经纬度双向换算、
投影切换（4326 / 3857）、图例联动、底图切换（卫星/街道/地形/浅色，含注记层）、坐标定位/拾取、
五类绘制、测距测面、卷帘对比、标注（本地持久化）、出图（A4/A3 · 横纵向 · 比例尺 · 图例）、
客户端空间分析（查询 → 缓冲 → 叠加 → 聚合，Worker 执行）、
地图 / 地球 / 全景三视图（Cesium 地球底图同步、3D 柱体、高抛流光弧线、分析结果 3D 表达）。

---

## 1. 目录结构

```
src/pages/gisMap/
├── index.vue                 演示页（路由 /gisMap），唯一页面入口
└── common/
    ├── index.types.js        原模块 16 种图层类型清单，仅作迁移对照（被 layers.spec 校验）
    ├── kernel/               渲染内核：契约 + OpenLayers 实现
    │   ├── types.js          唯一契约：枚举、LayerSpec、MapKernel
    │   ├── createKernel.js   内核注册表工厂
    │   ├── openlayers/       index / layers / draw / projection
    │   └── __tests__/
    ├── widgets/              通用挂件：Zoom / Legend / BasemapControl / CoordinateLocate / CoordinatePickUp
    ├── ToolTik/              工具：工具栏容器 + Draw / Measure / MapSwipe / MapSign / MapPrint / Analysis
    ├── analysis/             零依赖空间分析引擎
    │   ├── geo/              测地计算、归一化、布尔、关系、简化、投影折算
    │   ├── index/            R-tree / 格网索引 + 统一工厂
    │   ├── operators/        buffer / query / overlay / aggregate / pipeline
    │   └── worker/           协议、Worker 处理器、主线程客户端
    ├── globe/                Cesium 地球视图（镜像）+ globeMath / flowArcMaterial / analysisSymbology / deviceCapability
    ├── panorama/             three.js 全景原理演示
    ├── demo/                 演示页专属：geojson 装配、分级设色、底图数据
    └── data/                 省级边界数据
```

另：`scripts/copy-cesium.mjs` 在 `predev` / `prebuild` 时把 Cesium 运行时复制到 `public/cesium`；
`public/cesium` 已加入 `.gitignore`，部署前必须执行 `npm run build` 生成。

依赖方向是单向的：`index.vue → widgets / ToolTik → analysis`，反向不允许。
`analysis` 与 `kernel` 之间互不依赖，工具层可以同时用两者。

---

## 2. 分层架构

```
                ┌───────────────────────────────────────────┐
   页面层        │ index.vue：状态、面板布局、数据装配        │
                └───────────────┬───────────────────────────┘
                                │ props / emits
                ┌───────────────▼───────────────────────────┐
   组件层        │ widgets（纯展示挂件）                      │
                │ ToolTik（有副作用的工具：绘制/测量/标注…）  │
                └───────┬───────────────────────┬───────────┘
                        │ 只调内核契约           │ 只调算子
                ┌───────▼───────────┐   ┌───────▼───────────┐
   能力层        │ kernel 渲染内核    │   │ analysis 分析引擎 │
                │ （唯一碰引擎的地方）│   │ （零引擎依赖）     │
                └───────┬───────────┘   └───────┬───────────┘
                        │                       │
                ┌───────▼───────────┐   ┌───────▼───────────┐
   实现层        │ OpenLayers        │   │ geo / index /      │
                │ （可替换）         │   │ operators / worker │
                └───────────────────┘   └───────────────────┘
```

三条硬约束：

1. **坐标对外一律经纬度**。投影转换只发生在 `kernel/openlayers/projection.js` 里，挂件与工具不需要知道当前是 4326 还是 3857。
2. **组件不 import 任何引擎包**。样式、图层、交互全部用描述对象表达，由内核翻译。
3. **三视图隔离**：`common/globe` 与 `common/panorama` 由页面异步加载，地球只做视图镜像（消费 `selected-id` / `analysis-overlay` 等 props 并回写 `select`），不复制 2D 工具；切走即销毁 Cesium viewer。

---

## 3. 内核契约

`kernel/types.js` 是表现层与渲染引擎之间唯一的约定，共 27 个方法：

| 分类 | 方法 | 说明 |
| --- | --- | --- |
| 图层 | `addLayer(spec)` / `removeLayer(id)` | 同 id 重复添加会先移除旧图层 |
| | `reorder(ids)` / `setLayerVisible` / `setLayerOpacity` | 层级、显隐、透明度 |
| | `setLayerStyle(id, style)` | 动态改样式：分级设色、选中高亮 |
| | `setLayerClip(id, clip)` | 按视口比例裁剪，卷帘用 |
| | `getLayer(id)` / `listLayers()` | 取引擎图层对象 / 已注册 id |
| 视图 | `fitLonLatExtent` / `zoomBy` / `setCenter` | 都是经纬度入参 |
| | `getLonLatExtent` / `getZoom` / `getSize` | 读数 |
| | `getMetersPerPixel` | 视口中心 1 像素对应的地面米数，比例尺与出图用 |
| | `getRotation` / `setRotation` | 视图旋转（弧度） |
| 交互 | `on(event, handler)` | `click` / `pointermove` / `viewchange` / `viewrender`（逐帧）/ `rendercomplete` |
| | `screenToLonLat` / `lonLatToScreen` | 像素 ↔ 经纬度，气泡跟随要素靠它 |
| | `pickFeatureAt(pixel, options)` | 带命中容差的拾取 |
| | `setCursor` | 鼠标样式 |
| 扩展 | `addWidget(el, position)` | 把 DOM 挂到地图上（位置由 CSS 实现） |
| | `createDrawSession(type, options)` | 绘制会话，产出经纬度几何 |
| | `toDataURL(options)` | 按目标像素比重新渲染并导出台位图 |
| 生命周期 | `destroy()` | 释放挂件、图层、引擎实例 |

`LayerSpec`（图层描述）字段：`id` `kind` `sourceType` `url/params` `features` `style`
`visible` `opacity` `zIndex` `groupType` `properties`。

图层分组决定叠放顺序：`BaseLayer(0) → DefaultLayer(100) → SketchLayer(200) → TopLayer(300) → AnalysisLayer(400)`，
未显式给 `zIndex` 时按分组推导，保证悬挂顺序稳定。

内核用注册表工厂创建，换引擎只需 `registerKernel(type, factory)` 一行，页面完全不感知：

```js
const kernel = createKernel({ kernel: 'openlayers', container, projection: 'EPSG:4326' });
```

---

## 4. 内核实现要点（`kernel/openlayers/`）

**投影**：内核默认 EPSG:4326（原模块 wkid 4490，与 4326 数值等价，GeoJSON 零转换）；
演示页默认以 EPSG:3857 + 卫星影像启动，可随时切换 4326。卫星/街道/地形均为 3857 瓦片，
4326 视图下由 OpenLayers 自动重投影。切投影时页面重建内核，并保留选中的省份、测量结果与草图。

**图层收敛**：原模块 16 种图层类型 → 4 类 source：

| 旧类型 | kind | 备注 |
| --- | --- | --- |
| TileLayer / WebTileLayer / GoTileLayer / CustomTileLayer | `tile` | xyz |
| WMSLayer | `tile` | wms |
| SuperMapTileWMS / WMTSLayer / TianDituLayer | `tile` | 缺 tileGrid，**明确报错**而不是静默失败 |
| ImageryLayer / MapImageLayer | `raster` | image-wms |
| GeoJsonLayer / FeatureLayer / GraphicsLayer | `vector` | GeoJSON 要素 |
| VectorTileLayer / YJDVectorTileLayer | `vector-tile` | MVT |
| SceneLayer | — | 三维能力由独立场景承担 |

**样式描述语言**：`{ fillColor, strokeColor, strokeWidth, pointColor, pointRadius, pointStrokeColor, pointStrokeWidth }`；
另支持 `pointColorField: 'color'` 按要素属性取色（内核翻译成样式函数并按颜色缓存实例），
以及直接传引擎样式函数（演示页的分级设色就是这种，属于少数允许的例外）。

**卷帘**：OL 没有现成组件，做法是在图层 `prerender` 时对 canvas 做矩形裁剪、`postrender` 还原。
注意 canvas clip 只对 Canvas 渲染器有效，WebGL 图层不生效。

**位图导出**：先把 `pixelRatio` 提到目标倍数再 `renderSync`，等 `rendercomplete`
后逐图层 canvas 合成。每个画布的 `transform` 是「画布像素 → CSS 像素」，
导出画布是 CSS 尺寸的 scale 倍，所以把矩阵整体放大 scale 再 `drawImage`。
这样拿到的是**按目标分辨率重绘**的位图，不是放大的截图。

**一张踩过的坑**：OL 的 XYZ 瓦片网格默认按 3857 生成，4326 视图下必须给 source 显式传 `projection`，否则瓦片整片不显示。

---

## 5. 工具层（`ToolTik/`）

所有工具只依赖内核契约，用 props 收 `kernel`，用 `watch(() => props.kernel)` 绑定/解绑，
投影切换导致内核重建时自动重挂图层。
工具互斥由 `common/toolRegistry.js` 管理（草图/测距/测面/标注/坐标拾取同一时刻只占一个左键）；
工具浮层由 `common/panelRegistry.js` 管理（同一时刻只展开一个浮层）。

| 工具 | 实现要点 |
| --- | --- |
| `Draw` | 5 类几何 → OL Draw 的映射（矩形用「圆 + createBox」实现）；圆在 `drawend` 时按视图像素半径采样为 `Polygon`（32 ~ 128 段），统一输出经纬度 `Polygon`；草图由工具层保留 GeoJSON，切投影重建内核后重绘 |
| `Measure` | 绘制几何交给 `analysis/geo/geodesic` 算测地长度/面积；测距/测面各用一层（`measure:distance` / `measure:area`）；面板向工具栏右侧展开，收起保留结果且可用计数角标重新展开 |
| `MapSwipe` | 拖动比例 → `setLayerClip({side, ratio})`，左右两个图层各裁一半 |
| `MapSign` | 标记存 localStorage；编辑气泡用 `lonLatToScreen` 定位、订阅 `viewchange` 跟随；**每放一个点都要重建绘制会话**，因为图层被重建后旧会话持有的是已废弃的 source |
| `MapPrint` | 版面全部 Canvas 2D 绘制（不引 html2canvas / dom-to-image）；图幅按 cover 等比裁切不变形；比例尺分母 = 地面米数 ÷ 纸面米数，纸面米数由图幅像素按 96dpi 折算；比例尺条取 1/2/5×10ⁿ 的整数米 |
| `Analysis` | 见下一节；分析完成后把交集碎片与缓冲范围一起交给地球做 3D 展示 |

### 三视图与地球（`common/globe/`、`common/panorama/`）

- 顶部「地图 / 地球 / 全景」切换：二维容器用 `visibility` 隐藏，保留 OL 实例；地球懒加载 Cesium，切走即销毁 viewer。
- **Cesium 不通过 `vite-plugin-cesium` 引入**：`scripts/copy-cesium.mjs` 在 `predev` / `prebuild` 把运行时资源复制到 `public/cesium`，地球组件进入模式时才动态插入 `/cesium/Cesium.js` 与 widgets 样式。
- 地球作为二维的**视图镜像**：底图同步（卫星/街道/地形/浅色）、五级分位数设色、选中省份双向联动与 `flyTo`、城市/省名/路网开关。
- 3D 展示：省份按面积平方根拉伸的 3D 柱体（500 km 上限，顶面折线勾边）、12 条主要城市间的高抛流光弧线（自定义 GLSL 材质：紫→霓虹粉渐变 + 沿弧线移动亮头拖尾）。
- 分析结果 3D 深化：缓冲范围按 `bufferDistance` 拉成低矮半透明琥珀体；覆盖碎片按省份分配暖色板并拉伸成柱体，前 3 名带顶部标签；柱体/缓冲体带 550ms 生长动画；点击柱体在面板显示省份、覆盖面积与占比。符号化规则在 `common/globe/analysisSymbology.js`（纯函数有单测）。
- 性能与清晰度：进入前检测 WebGL2（不支持则留在二维并提示），低端设备先确认；初始化显示加载遮罩；后台标签页暂停 Cesium 渲染循环；Viewer 关闭 `useBrowserRecommendedResolution` 并按 `devicePixelRatio` 渲染（最高 2 倍像素比）保证文字与线条清晰。
- 全景为 three.js 原理演示（程序化等距圆柱贴图 + 球体内壁），不依赖外部街景数据。

---

## 6. 空间分析引擎（`analysis/`）

分四层，越往下越纯：

| 层 | 内容 | 约束 |
| --- | --- | --- |
| `geo/` | 归一化、测地量算、DMS、局部等距投影、布尔运算、空间关系、简化 | 纯函数，零框架依赖 |
| `index/` | R-tree、格网索引、统一工厂 | 只存 `id + bbox`，几何留在调用方 |
| `operators/` | buffer / query / overlay / aggregate / pipeline | 输入输出统一为 `Layer` |
| `worker/` | 协议、Worker 处理器、主线程客户端 | 只传纯数据 |

设计取向：

- **算子只做一件事**，能力靠编排组合（`buffer → query / overlay → aggregate`）。
- **索引负责粗糙筛**：查询先 bbox 粗筛候选，再在候选集上做精确谓词判定，把 O(n) 压到 O(候选)。
- **布尔运算借 @turf**：多边形布尔退化情况太多，自研集中在预处理（自相交修复、容差吸附）与快速排除上。
- **聚合是唯一改变数据形态的算子**：Layer → 统计表（`{ rows, totals }`）。
- **索引自动选型**：纯点走格网，含面/线走 R-tree。

### 分析链：为什么是「三段」而不是「一条 pipeline」

`runPipeline` 会把上一步结果直接喂给下一步，但步骤参数是静态的，
而本模块的链路是「缓冲结果作为叠加的目标图层」——参数依赖上一步的返回值。

于是拆成三段，每段回到主线程后把上一步结果作为下一段的起点：

```
段① [query(contains) → buffer]              起点：init 传入的省级数据集
段② [overlay(intersect)]  source = 全部省级面   目标图层 = 段① 的缓冲面
段③ [aggregate]           source = 段② 的交集碎片  按 subject.name 分组
```

为此 `RUN` 消息新增了可选的 `source` 字段（缺省仍用 `init` 的数据集）：

```js
client.run(steps, { source: { features, count } });
```

两个必须注意的点：

1. **Proxy 过不了线程边界**。`selected` 这类响应式对象读到的是 Proxy，`postMessage` 会抛
   `could not be cloned`。过边界前统一用 `toPlainGeometry()` 摊平成 `{ type, coordinates }`
   （入口只传算子需要的字段）。
2. **谓词要用 `contains` 而不是 `intersects`**。后者包含边界接触，
   会把与选中省共享边界的邻省一起命中，语义就变成「缓冲一堆省」了。

---

## 7. 测试与验证

```bash
npm test            # vitest run，当前 65 个文件 / 524 个用例
npm run build       # 生产构建（prebuild 自动同步 Cesium 资源到 public/cesium）
npm run dev         # 8088 端口起页面，浏览器验证交互
```

测试用分组编号，覆盖到可以脱离浏览器验证的部分：

| 组 | 范围 |
| --- | --- |
| R / S / T | Worker 协议、处理器、客户端（含分段 `source`、取消、并发拒绝） |
| U | 图层类型映射与契约（16 种旧类型全覆盖、层级推导） |
| V | 标注数据模型（要素转换、配色、localStorage 降级） |
| W | 出图版式（纸张、cover 裁切、比例尺、占比） |
| X | 分析链（三段编排 + **用真实算子在本机跑通整条链**、Proxy 克隆） |
| Y | 测量计算与格式化 |
| Draw 组 | 绘制几何归一化（圆采样为 `Polygon`、分段数边界、3857 → 4326 写出） |
| Z | 地球展示量算（柱体高度缩放、高抛弧线端点/弧顶/高度钳制） |
| 分析组 | 分析结果 3D 符号化（分省配色、占比标签、柱高、缓冲体高度、缓动） |
| 设备组 | WebGL2 支持检测、低端设备判断 |
| 其余 | geo / index / operators 各自的分组用例 |

浏览器侧只验证「离不开 DOM / WebGL / Worker 的部分」：图层渲染、投影切换后位置一致、
卷帘拖拽、气泡跟随、出图预览、分析结果上图与面板数值、三视图切换与地球展示。
地球部分在无头浏览器中受节流限制无法截图，视觉细节需在真实浏览器中人工确认。

---

## 8. 扩展指南

- **加挂件**：新建 `widgets/X/index.vue`，`props` 收 `kernel`，只调契约方法；
  `watch(() => props.kernel)` 里绑定/解绑视图事件。
- **加算子**：在 `operators/` 里写 `(input, params, context) => Layer`，
  记得每轮循环调 `throwIfAborted(context.signal)`；然后注册到 `pipeline.js` 的 `OPERATORS`。
- **加图层类型**：先在 `LayerSpec.kind` 里找到对应 source 类别，再在 `openlayers/layers.js`
  的 `createLayerFromSpec` 分支里实现；暂不支持的显式抛错，不要静默返回空图层。
- **换内核**：实现同一套契约后 `registerKernel('cesium', factory)`，页面只改 `createKernel({ kernel })` 一处。
- **扩展地球展示**：纯计算/规则放 `common/globe/` 下的纯函数模块（`globeMath.js`、`analysisSymbology.js`、`deviceCapability.js`），
  含 Cesium 材质的放 `flowArcMaterial.js`；这样规则可单测，组件只负责实体装配与生命周期。
