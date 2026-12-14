# 首页 · 3D 太阳系作品集

用一个可交互的太阳系承载 7 个 DEMO 入口：行星是导航节点，悬停出项目信息卡，点击进入对应页面。

技术栈：Vue 3 + three.js r184（WebGPU 优先、WebGL2 兜底）+ Vite。

---

## 一、设计取舍

1. **太阳系只是视觉载体。** 首页不承载任何天文知识，行星的尺寸、轨道、周期都只为构图服务，项目信息才是内容。
2. **写实底 + 科幻皮。** 行星保留真实贴图维持可信度，科幻感来自轨道能量流、全息网格、日冕射线这些叠加层，而不是替换贴图。
3. **数据与渲染分离。** `planets.js` 只描述「怎么画、点了去哪」，`projects.js` 只描述「给人看什么」，两边用 `id` 关联。
4. **参数外置。** 所有手感相关的数字集中在 `common/config.js`，调参不改逻辑。
5. **可降级。** WebGPU 不可用时自动回落 WebGL2；TSL 写同一份材质，两个后端都能编译。

---

## 二、目录结构

```
src/pages/home/
├── index.vue                     页面壳：DOM 控件、信息卡、项目目录、路由跳转
└── common/
    ├── config.js                 全部可调参数（入场/空闲/泛光/后处理/轨道/星空）
    ├── classes/
    │   ├── SolarSystem.js        总控：渲染器、相机、控制器、后处理、拾取、入场、空闲环绕
    │   └── Cosmos.js             星空：银河背景球 + 三层 HDR 星点
    ├── bodies/
    │   ├── index.js              工厂：数据里的 category → 具体类
    │   ├── CelestialBody.js      基类：分组、拾取球、hover 过渡、入场展开、销毁
    │   ├── Star.js               太阳：本体 + 菲涅尔壳 + 日冕 + 点光源
    │   ├── Planet.js             行星基类：轨道/倾角/自转与特征层组装
    │   ├── TerrestrialPlanet.js  岩石行星：高粗糙度、薄大气
    │   ├── GasGiant.js           气态巨行星：中粗糙度、厚大气
    │   └── IceGiant.js           冰巨星：低粗糙度、最强大气
    ├── features/                 可复用的视觉层，按需挂到天体上
    │   ├── OrbitLine.js          轨道能量带
    │   ├── Atmosphere.js         大气菲涅尔辉光
    │   ├── CloudLayer.js         云层（目前只有地球）
    │   ├── RingSystem.js         行星环（土星）
    │   ├── HoloShell.js          全息网格壳（hover 显现）
    │   └── Corona.js             日冕射线
    ├── data/
    │   ├── planets.js            天体视觉数据（尺寸、轨道、配色、贴图键）
    │   └── projects.js           项目文案（标题、简介、标签、指标）
    └── utils/
        ├── textures.js           贴图并行预加载
        ├── scales.js             真实天文周期 → 可视速度的压缩映射
        └── math.js               缓动、帧率无关阻尼、角度换算
```

---

## 三、数据流

### 3.1 3D 侧

```
PLANETS（纯数据）──category──▶ 工厂 ──▶ new Class(data, ctx) ──▶ build()
```

`ctx` 汇总 `scene / camera / renderer / textures`，由 `SolarSystem.init()` 逐层传给天体。

新增一颗行星只需在 `planets.js` 加一条数据；只有新增**类别**（如「矮行星」）才需要登记到 `bodies/index.js` 的映射表。

### 3.2 UI 侧

| 来源 | 提供什么 |
|---|---|
| `planets.js` | 3D 定位、`themeColor`、`page.path`（能不能点、点去哪） |
| `projects.js` | 标题、简介、标签、指标（信息卡与目录的文案） |

两边以 `planet.id` 为关联键，`index.vue` 用 `computed` 合并成 `projectEntries` 供目录渲染。

### 3.3 上下行

- **下行**：滑块/按钮 → `watch` → `SolarSystem.setTimeScale / setPaused / setOrbitsVisible / resetView`
- **上行**：3D 每帧回调 `onHoverChange / onHoverMove` → Vue 响应式状态 → 信息卡跟随投影位置

页面不直接持有任何 three 对象，`system` 用 `shallowRef`——Vue 的深层代理会递归改写 Three 的矩阵与内部状态。

---

## 四、渲染架构

### 4.1 初始化顺序（关键）

`SolarSystem.init()` 的顺序不是随意的，其中**预热必须早于入场初始化**：

```
1. 创建渲染器（WebGPU 优先，失败回落 WebGL2）并 init()
2. 相机、OrbitControls、把 canvas 挂进容器
3. 并行预加载贴图（带进度回调 → 页面进度条）
4. 构建场景：Cosmos → Star → 8 个 Planet
5. setupPipeline()      后处理节点图
6. compileAsync(scene, camera) + pipeline.render()   ← 预热
7. setupIntro()         把所有天体归零隐藏，分配展开延迟
8. bindEvents()
9. setAnimationLoop()
```

第 6 步必须在第 7 步之前：`compileAsync` 内部是靠 `render(scene, camera)` 遍历场景来收集材质的，**`visible = false` 的对象会被直接跳过**。如果先执行 `setupIntro()`（它会把每个行星整组隐藏），行星与轨道的着色器就会漏掉编译，卡顿被推迟到入场动画里「行星开始展开」的那一帧。

`pipeline.render()` 在预热时还会顺带完成贴图上传与后处理离屏纹理分配。此时画面被加载遮罩盖住，用户看不到中间态。

### 4.2 场景图

```
scene
├── cosmos.group
│   ├── backdrop   银河背景球（BackSide，跟随相机）
│   └── stars      12200 个 HDR 点（加法混合，跟随相机）
├── star.group    （太阳，位于原点）
│   ├── mesh       日面：贴图 × 噪声闪烁 × HDR 1.6
│   ├── shell      菲涅尔外壳，1.14 倍半径
│   ├── corona     日冕射线，4.2 倍半径的公告板
│   └── light      PointLight（decay 0，均匀照亮行星）
└── planet.group × 8
    ├── features.orbit   轨道能量带（不随公转/倾角变化）
    └── pivot            绕 Y 轴旋转 = 公转
        └── tiltGroup    x 偏移 = 轨道半径，z 旋转 = 轴倾角
            ├── mesh     行星本体（自转）+ 全息壳
            ├── pickMesh 放大的隐形拾取球
            ├── atmosphere / clouds / ring
```

用「场景图层级」代替手写矩阵：每帧只改 `pivot.rotation.y` 和 `mesh.rotation.y`，公转、倾角、自转的复合变换由父节点自动累加。

### 4.3 后处理链

```
scenePass ──▶ afterImage（残影）──▶ ┬─▶ bloom（泛光）
                                    ├─▶ anamorphic（变形光晕，当前关闭）
                                    └─▶ 原图
                                          ↓ 相加
                                    chromaticAberration（色散）
                                          ↓
                                     outputNode
```

参数全部用 `uniform` 持有，点击行星时把泛光、残影、色散一起拉高，形成「跃迁」感，改值不触发材质重编译。

`anamorphic` 已通过 `postfx.anamorphic.enabled` 关闭。关闭原因见第八节。

### 4.4 资源生命周期

three 不托管 GPU 资源，`dispose()` 里逐层释放：

- 天体：`CelestialBody.dispose()` 递归遍历 group，释放 geometry / material
- 贴图：`SolarSystem.dispose()` 统一释放 `this.textures`
- 后处理：`bloomPass / anamorphicPass / afterImagePass / pipeline` 各自 dispose 离屏纹理
- 渲染器：`controls.dispose()`、`renderer.dispose()`、移除 canvas 与事件监听

`Sprite` 的 geometry 是 three 内部共享的单例，只释放材质。

---

## 五、天体构成

### 5.1 类别与默认表现

| 类别 | 类 | roughness | 大气 |
|---|---|---|---|
| 岩石行星 | `TerrestrialPlanet` | 0.95 | 1.04 倍，强度 0.18 |
| 气态巨行星 | `GasGiant` | 0.72 | 1.06 倍，强度 0.36 |
| 冰巨星 | `IceGiant` | 0.55 | 1.07 倍，强度 0.50 |

数据里的 `render` 字段会浅合并覆盖这些默认值（例如地球的 `clouds: true`、土星的 `ring`）。

### 5.2 特征层

| 层 | 实现要点 |
|---|---|
| `OrbitLine` | `RingGeometry` 窄环带 + 极坐标 `atan(z,x)` 参数化，沿周长滚动的亮段就是「能量流」；径向用 `smoothstep` 做软边 |
| `Atmosphere` | 菲涅尔 `pow(1 - dot(normalView, viewDir), power)`，加法混合，只亮边缘 |
| `CloudLayer` | 独立球壳 + 贴图，半径略大于地表避免 z-fighting |
| `RingSystem` | `RingGeometry` 的 UV 按「到圆心的距离」重算 u，让一维环带贴图沿半径铺开 |
| `HoloShell` | 球面 UV 用 `abs(sin(k·u))` 的零点画经纬线；hover 时由 `hoverAmount` 驱动 `uniform` 淡入，平时 `visible = false` 零 draw call |
| `Corona` | 公告板 Sprite，用 `(cosθ, sinθ)` 作为 `mx_noise_float` 的采样域生成放射状光芒；保留深度测试，让太阳球体自动遮掉中心 |

---

## 六、动画与交互

### 6.1 入场（2.6 秒）

| 时间 | 动作 |
|---|---|
| 0 → 0.9s | 星空、太阳从纯黑渐亮（`introUniform` 0→1） |
| 0 → 2.6s | 相机从 `(0,190,430)` 缓出到默认视角 `(0,55,125)` |
| 0.5 → 2.56s | 行星按轨道半径由内向外依次展开，每颗 0.8s，间隔 0.18s |

行星展开是缩放整个 group，轨道与行星一起从太阳位置「长」出来。

入场期间**不调用 `controls.update()`**——它会按 `min/maxDistance` 把相机夹回 300 以内，而入场起点距离是 470。结束（或用户按下指针/滚轮）后调用 `finishIntro()` 一次性落位并交还控制权。

### 6.2 hover 联动

`setHovered(body)` 一处触发四处反馈：

- 行星放大 1.12 倍、公转速度降到 0（阻尼过渡）
- 大气强度 ×1.9、轨道亮度 ×3.4
- 轨道能量流加速（0.08 → 0.22 圈/秒）
- 全息网格壳淡入

屏幕指针移动才做射线拾取（`pointerDirty` 标记），拾取目标是放大的隐形球，避免小行星点不中。

### 6.3 点击跳转

`warpTo(planet)` 放大目标行星 + 后处理拉满 → 520ms 后 `router.push`，同时 pinia 里的全屏遮罩用行星主题色淡入，两边用同一 `themeColor` 衔接。

### 6.4 空闲环绕

无操作 5 秒后，镜头以 0.07 rad/s（约 90 秒一圈）绕太阳旋转。

不用 `OrbitControls.autoRotate`——它的角度按帧累加，不读 delta，144Hz 屏幕上会快 2.4 倍。这里按 `speed × dt` 自己驱动，并用 `blend` 做淡入淡出（启动慢、停止快）。

入场中、跳转中、悬停行星、暂停时都不环绕。

---

## 七、参数入口

全部在 `common/config.js`：

| 分组 | 内容 |
|---|---|
| `intro` | 入场起点、时长、点亮时长、行星节奏 |
| `camera` | fov、初始位置、缩放范围、俯仰限制、阻尼 |
| `idle` | 开关、延迟、角速度 |
| `bloom` | 强度、半径、阈值 |
| `postfx` | 变形光晕（含 `enabled`）、色散、残影 |
| `orbit` | 每圈亮段数、基础流速、悬停流速 |
| `stars` | 三层星点的数量、半径、亮度 |
| `transition` | 点击放大的时长与跳转延迟 |

---

## 八、踩过的坑

**1. WebGPU 的点固定 1px。** `PointsNodeMaterial.sizeNode` 在 WebGPU 后端无效。星点的「大小差异」改用 HDR 亮度 + 泛光表现。

**2. WebGPU 不支持 `LineLoop`，`linewidth` 也基本失效。** 轨道从 `Line` 改成 `RingGeometry` 窄环带，宽度可控、还能做软边与流光。

**3. `MeshToonNodeMaterial` 在 r184 有空间不匹配的问题。** `ToonLightingModel` 用 `normalGeometry`（模型空间）去点乘 `lightDirection`（视图空间），而行星在自转，亮面会跟着乱转、永远对不准太阳。其他光照模型（Phong / Physical / GGX）用的都是 `normalView`。卡通方案因此回退，材质恢复为 `MeshStandardNodeMaterial`。

**4. 为了迁就后处理阈值而推高主体亮度是错的。** 曾把太阳 HDR 从 1.9 推到 3.2，只为让 `anamorphic` 的阈值能区分太阳和星点；结果太阳被色调映射压成白团，日面纹理全丢。现在太阳回到 1.6，`anamorphic` 整体关闭。

**5. 圆形光晕精灵是无效层。** 它的渐变在 0.42 处 alpha 已降到 0.16，而 sprite 中心被太阳球体遮挡，可见区只剩 1~2.3 倍半径、alpha < 0.15。已删除。

**6. `compileAsync` 会跳过 `visible = false` 的对象。** 预热必须早于入场初始化，否则行星材质的编译会推迟到入场动画中，表现为「行星开始展开时卡一下」。

**7. 时间压缩。** 真实公转周期跨度近 700 倍（水星 88 天 vs 海王星 60182 天）。`utils/scales.js` 用 0.45 次幂压缩后映射到 8~90 秒，保留「近快远慢」的相对顺序。
