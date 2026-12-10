# 视觉与 GLB 接入

本文记录当前视觉实现、英雄坦克 V1、PBR/光照方案，以及后续替换 GLB 模型的接口约定。

---

## 1. 当前视觉基线

- 渲染器：Three.js `WebGPURenderer`，可选用 `?webgl=1` 调试。
- 相机：斜视角正交相机，45° 方位角、52° 俯角。
- 色调映射：`ACESFilmicToneMapping`，曝光 `CONFIG.render.exposure`。
- 阴影：`PCFSoftShadowMap`，主方向光 2048 阴影贴图。
- 地面/墙体/掩体：程序化几何 + `MeshStandardNodeMaterial`。
- 玩家坦克：程序化英雄坦克，PBR 材质。
- 敌方坦克：程序化低模，按兵种颜色区分。
- Debug：贴地碰撞圆环、系统耗时、AI/关卡信息。

---

## 2. V1 英雄坦克

实现位置：`common/render/GameRenderer.js`

### 结构

- 下车体
- 上车体
- 倾斜首上装甲
- 左右履带
- 挡泥板
- 每侧 4 个负重轮
- 独立炮塔
- 炮塔前装甲
- 舱盖
- 储物箱
- 天线
- 炮管
- 炮口制退器
- 车头灯
- 尾部排气

### 节点预留

- `turret` Group：炮塔旋转。
- `barrel` Group：炮管后坐，后续开火时移动 `barrel.position.z`。
- `debugRing`：贴地碰撞体线框。

### PBR 材质

英雄坦克使用独立材质组：

| 材质 | 用途 | 参数方向 |
|---|---|---|
| `armor` | 主装甲 | 低金属度、中等粗糙度 |
| `armorDark` | 深色装甲/侧裙 | 略高金属度 |
| `rubber` | 履带 | 低金属度、高粗糙度 |
| `metal` | 炮管、轮组 | 高金属度、低粗糙度 |
| `accent` | 车灯、阵营强调色 | 发光、低粗糙度 |

材质使用 `MeshStandardNodeMaterial`，支持 `metalness`、`roughness`、`emissive` 等 PBR 参数。

### 光照

`buildLighting()` 当前使用：

- 低强度环境光。
- 半球光。
- 暖色主太阳光，带软阴影。
- 冷色补光，照亮金属暗部。
- 暖色轮廓光，把坦克从背景中分离。

调整入口：`common/render/GameRenderer.js` 的 `buildLighting`。
曝光入口：`common/config.js` 的 `render.exposure`。

---

## 3. GLB 模型接口

### 目录

```text
common/render/models/
├─ TankModelRegistry.js
├─ tankModelDefinitions.js
└─ index.js
```

### 模型定义

`tankModelDefinitions.js`：

```js
hero: {
  id: 'hero',
  url: null, // 填 '/models/tank/hero.glb'
  scale: 1,
  rotationY: 0,
  nodes: {
    turret: 'turret',
    barrel: 'barrel',
    muzzle: 'muzzle',
  },
  fallback: 'hero',
}
```

已预留：

- `hero`
- `scout`
- `heavy`
- `sniper`

### 运行流程

```text
GameRenderer.init
  → models.preload()
  → url 为空：跳过
  → url 存在：动态 import GLTFLoader，加载并缓存模板

syncTank
  → modelId 查找模板
  → 有模板：clone GLB
  → 无模板：程序化 hero / enemy fallback
```

### GLB 规范

- 1 单位 = 1 米。
- 原点在车体底部中心。
- 车头朝 `+Z`。
- 炮塔节点命名 `turret`。
- 炮管节点命名 `barrel`。
- 炮口空节点命名 `muzzle`。
- 模型比例不一致时改 `scale`。
- 朝向不一致时改 `rotationY`。
- 碰撞体仍然使用 ECS 的 `Collider`，不要用视觉网格做碰撞。
- 需要在代码里按阵营染色的 Mesh，可设置 `userData.teamColor = true`；注册表会克隆材质并覆盖颜色。
- 建议准备 LOD，但当前注册表只加载一个模板。

### 切换步骤

1. 把 GLB 放到 `public/models/tank/`。
2. 修改 `tankModelDefinitions.js` 的 `url`。
3. 确认节点名和朝向。
4. 刷新页面。

不需要改 ECS、AI、关卡或战斗系统。

---

## 4. 后续视觉路线

### V1：英雄坦克 + 光照

已完成：

- 英雄坦克几何。
- PBR 材质。
- 三点光照。
- ACES。
- 阴影质量提升。
- GLB 接口。

下一步：

- 实际查看画面后调曝光、金属度、阴影强度。
- 接炮管后坐。
- 加炮口火光和车灯 glow。
- 用贴图 PBR 替换纯色 PBR。

### V2：环境

- PBR 地面：沥青/泥土、法线、粗糙度、污渍。
- 掩体换模块化资产。
- 场景道具：路障、集装箱、油桶、废弃车辆。
- 履带印、弹坑、贴花。
- HDRI、雾、远景。
- 统一比例和色温。

### V3：特效与声音

- 炮口火光、烟圈、弹壳。
- 命中火花、装甲碎片。
- 爆炸烟尘、尘土尾迹。
- 开火/命中/爆炸/履带音效。

### V4：后处理与质量档位

- 轻微 bloom。
- SSAO/GTAO。
- 色彩分级。
- FXAA/TAA。
- 低/中/高画质。

### V5：资产管线

- 全部坦克 GLB。
- LOD。
- KTX2 贴图压缩。
- Meshopt/DRACO。
- 加载进度。
- 地图编辑器预制体调色板。

---

## 5. 真实感原则

1. **先光照，后模型**：光照和材质对了，低模也会好看。
2. **真实感服务可读性**：保留阵营色、轮廓、血条、弹道和炮口火光。
3. **不要过度后处理**：bloom、暗角、颗粒都要克制。
4. **统一比例**：坦克、掩体、相机视野必须一致。
5. **环境叙事**：道具、污渍、履带印比单纯堆面数更有效。

---

## 6. 性能注意

- WebGPU 仍然需要控制 draw calls。
- 高模、高清贴图、实时阴影和后处理会快速吃掉帧率。
- 后续需要 LOD、Instancing、纹理压缩和阴影预算。
- 模型注册表目前每个实体克隆一份模板；同屏大量坦克时应改为 InstancedMesh 或共享材质策略。
- GLB 加载失败会自动回退程序化模型，不会阻塞游戏。
