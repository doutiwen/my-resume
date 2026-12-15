# GIS 地图模块 · 交接说明

> 用途：新开对话时先读这份文件，再读同目录的 `README.md`，即可接着做，不需要重新梳理上下文。
> 最后更新：2026-12-15

## 1. 一句话现状

gisMap 已经从一个二维演示，扩展成「地图 / 地球 / 全景」三视图的模块：

- **地图**：OpenLayers 2D，承担绘制、测量、标注、分析等全部操作；
- **地球**：Cesium 3D，定位为**视图镜像**，不做独立工具，负责选中联动、底图同步、专题着色、分析结果展示；
- **全景**：three.js 原理演示，不是真实街景覆盖。

默认进入地图模式，底图为卫星影像，默认投影 3857。

## 2. 关键设计决策（后续不要轻易推翻）

1. **二维是操作台，三维是展示层**：测距、测面、草图、空间分析只在 2D 实现；地球不重复这些工具。
2. **选中状态统一入口**：页面里的 `selectProvinceById(id)` 同时更新二维高亮、统计卡、分析对象；地球通过 `selected-id` 读取、通过 `select` 事件回写。
3. **绘制退出语义**：
   - 「结束」按钮 / `Esc` / 收起工具栏 / 切换工具 = 退出并放弃未完成图形；
   - 地图上**右键** = 结束并保留当前图形（草图和测量都支持）；
   - 点数不足（线 <2 点、面 <3 顶点、圆半径 0）不留下空要素。
4. **工具互斥**：草图、测距、测面、标注、坐标拾取通过 `common/toolRegistry.js` 互斥，同一时刻只有一个占用左键。
5. **浮层收纳**：`common/panelRegistry.js` 保证工具浮层同一时刻只展开一个；测量面板按类型互斥，并用数量角标提示被收起的结果。
6. **Cesium 按需加载**：不使用 `vite-plugin-cesium`（它会把 6MB Cesium.js 注入全站 index.html），改为本地静态资源 + 进入地球模式时动态加载。
7. **投影与底图**：卫星/地形/街道图都是 3857 瓦片；4326 视图由 OpenLayers `ReprojTile` 自动重投影，不再自动切投影或回退底图。

## 3. 文件地图

页面与模块：

| 路径 | 职责 |
| --- | --- |
| `src/pages/gisMap/index.vue` | 页面编排：内核、选中、底图、模式切换、工具装配、地球 props |
| `src/pages/gisMap/README.md` | 原有架构说明（分层、内核契约、事件） |
| `common/kernel/openlayers/` | OpenLayers 内核：图层、绘制会话、投影、拾取、卷帘裁剪、出图 |
| `common/kernel/types.js` | 内核契约与事件常量（含 `VIEW_RENDER`） |
| `common/toolRegistry.js` | 工具互斥注册表 |
| `common/panelRegistry.js` | 浮层互斥注册表 |
| `common/ToolTik/` | 绘制、测量、标注、空间分析、出图、卷帘 |
| `common/widgets/` | 坐标定位、坐标拾取、底图、图例、缩放 |
| `common/globe/index.vue` | Cesium 地球：底图、城市、省名、路网、选中、分析叠加 |
| `common/panorama/index.vue` | three.js 全景原理演示 |
| `common/demo/basemapData.js` | 底图列表（浅色/街道/地形/卫星） |
| `common/demo/layerStyle.js` | 分级设色、图例色带（`DEFAULT_COLORS`） |
| `common/demo/useGeoJson.js` | 省级要素归一化，输出 `{ id, properties:{name,gb,area}, geometry }` |
| `common/analysis/**` | 几何、索引、算子、Worker 分析链 |
| `scripts/copy-cesium.mjs` | 把 Cesium 运行时资源复制到 `public/cesium` |
| `package.json` | `predev` / `prebuild` 自动复制 Cesium 资源 |
| `.gitignore` | 已忽略 `public/cesium`（构建时生成） |

## 4. 本次对话完成的改动

### 4.1 交互与工具

- 草图绘制新增「结束」按钮、`Esc`、右键三种退出方式，并有操作提示卡；
- 草图颜色由绿色改为蓝色（`#2563eb`），避免与分级设色/卫星底图混淆；
- 工具互斥（草图/测距/测面/标注/坐标拾取）；
- 两个测量实例的图层拆成 `measure:distance` / `measure:area`，清除互不影响；
- 地图点击只拾取省份图层（含卷帘对照层），点到标注/测量/草图/分析叠加面不再清空选中；
- 投影切换重建内核后保留选中省份、测量结果并重绘；草图按原策略清空；
- 坐标定位面板改为向按钮右侧展开，不再溢出视口；
- 分析面板：切换选中自动清理旧结果、支持取消、旧任务不会覆盖新任务；
- 标注气泡跟随每一帧渲染（`VIEW_RENDER`），并做视口边界钳制/上下翻转；
- 出图时临时挂起卷帘裁剪，导出完整地图，结束后恢复；
- 透明度滑块同步卷帘对照层；
- 底图面板改为点击展开 + 点击外部关闭；
- 光标反馈：绘制/测量/标注/拾取激活时显示十字光标；
- 可访问性：图标按钮 `aria-label`、面板 `role`、`aria-expanded`、`Esc` 关闭浮层、小屏图例保留入口；
- 坐标读数用 `requestAnimationFrame` 合帧；
- 标注删除/清空增加两步确认；
- 右键提交点数不足时给出提示；
- 草图绘制的面/矩形可直接作为空间分析对象（圆暂不支持）。

### 4.2 底图

- 默认底图改为 Esri 卫星影像，默认投影 3857；
- 「地形」从纯色假瓦片换成真实服务：晕渲 `World_Shaded_Relief`、地形图 `World_Topo_Map`；
- 移除无意义的「深色」底图；
- 新增「街道图」`World_Street_Map`，含道路、铁路、城市与地名标注；
- 卫星/地形/街道在 4326 下走 OL 栅格重投影；
- 出图等待兜底从 400ms 提高到 1200ms，适配重投影；
- 底部版权署名按底图切换。

### 4.3 三视图

- 顶部中央新增「地图 / 地球 / 全景」开关；
- 二维容器用 `visibility` 隐藏，保留 OpenLayers 实例和尺寸，切回不重建；
- 地球懒加载，切走即销毁 Cesium viewer；
- 全景用程序化等距圆柱贴图 + 球体内壁，展示「采集→存储→渲染→索引」原理。

### 4.4 地球（视图镜像）

- Cesium 底图与二维同步：卫星/地形/街道图；浅色用纯色球体；
- 省份按与二维相同的五级分位数色带和透明度着色；
- 24 个城市点/标注，8 个主要城市初始可见，其余 6000km 内显示；
- 省名标签（黄色，8000km 内显示），面板可开关；
- 路网透明瓦片 `World_Transportation`，面板可开关，放大后显示；
- 点击省份显示名称/面积并高亮，同时回写二维选中；
- 二维选中省份后切地球，会自动 `flyTo` 该省并高亮；
- 分析完成后，交集结果以橙色叠加到地球并自动定位；清除分析或切换选中时同步移除。

## 5. Cesium 接入细节（容易踩坑）

- 依赖：`cesium`（1.148.x）；**没有** `vite-plugin-cesium`；
- 运行时资源：`scripts/copy-cesium.mjs` 在 `predev` / `prebuild` 时复制
  `node_modules/cesium/Build/Cesium` 下的 `Cesium.js / Assets / Workers / Widgets / ThirdParty`
  到 `public/cesium`；
- 地球组件内部动态插入 `/cesium/Cesium.js` 和 `/cesium/Widgets/widgets.css`，只进入地球模式才请求；
- Cesium 通过脚本标签自行推断 `CESIUM_BASE_URL`，不要手动写死；
- 不使用 Cesium ion，影像用 Esri，地形用椭球；
- `public/cesium` 已在 `.gitignore`，部署时必须执行 `npm run build` 生成。

## 6. 验证状态

已通过：

- `npm run build`；
- `npm test`：61 个文件 / 512 个用例；
- 浏览器实测：
  - 三模式切换正常；
  - 地球加载、城市标注、路网开关正常；
  - 二维选中「青海省」→ 切地球，面板显示「青海省 · 69.7 万 km²」，无报错。

**未完成自动化验证（建议手动确认）**：

1. 地球点击省份 → 二维回写：Cesium 忽略无头浏览器的合成事件，自动化点不动，代码用的是标准 `ScreenSpaceEventHandler + scene.pick`；
2. 分析结果在地球上的橙色叠加与自动定位；
3. 4326 下卫星影像的平移/缩放流畅度和出图完整性；
4. 街道图/地形在 4326 下的实际显示效果。

## 7. 已知限制与下一步（按优先级）

1. **手动验收上面 4 项**，尤其是地球点击回写；若失效，可改为
   `camera.pickEllipsoid` 取经纬度 + 点在面内判断的兜底方案。
2. **地球展示增强**：3D 柱体（按面积/指标拉伸）、城市流向弧线；目前都没做。
3. **草图跨投影保留**：现在重建内核会清空草图；如需保留，要把圆/矩形先采样成多边形再存。
4. **圆作为分析对象**：GeoJSON 写出圆是空 `GeometryCollection`，需要在核心里把圆采样成多边形。
5. **地形**：当前是椭球地形；如允许 Ion token，可接 Cesium World Terrain；否则保持现状。
6. **移动端/性能**：Cesium 资源较大，低端设备可考虑默认停留在二维或提示手动切换。
7. 低优先级：测量结果面板与图例/底图的进一步收纳、更多分析结果的 3D 表达。

## 8. 常用命令与入口

```bash
npm run dev    # 开发，predev 会同步 Cesium 资源
npm run build  # 生产构建，prebuild 会同步 Cesium 资源
npm test       # vitest
```

- 路由：`/gisMap`
- 开发端口：`8088`（被占用时自动顺延，例如 `8089`）
- 测试文件与源码同级的 `__tests__` 目录。

## 9. 新对话建议开场

> 请先读 `src/pages/gisMap/HANDOFF.md` 和 `src/pages/gisMap/README.md`，从「第 7 节 · 下一步」的第 1 项开始继续。已完成项不要重做；修改后请运行 `npm run build` 和 `npm test`。
