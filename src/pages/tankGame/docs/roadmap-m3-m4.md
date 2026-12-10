# 坦克大战 M3 / M4 路线图

> 归档位置：`src/pages/tankGame/docs/roadmap-m3-m4.md`
>
> 当前基线：ECS 内核、WebGPU 渲染、状态机、Debug Inspector、基础 AI、难度系统、关卡编排和视觉 V1 已完成；M1 战斗手感尚未完成，M2 的 Squad 协同、多地图和编辑器仍待推进。
> 本文只规划 M3（物理与回放）和 M4（性能与内容），不包含 M1/M2 的完整实现细节。

---

## 0. 前置条件

M3/M4 开始前，建议至少满足：

- M1 战斗手感完成：准星、炮口火光、命中火花、震屏、音效、数值调优。
- M2 基础能力已完成：掩体、Steering、A*、波次导演、难度系统；Squad 协同、多地图和编辑器可按需继续。
- Debug Inspector 能查看实体、系统耗时、AI 状态、关卡阶段和碰撞体。
- 单测与生产构建稳定通过。

M3 和 M4 可以部分并行，但不要同时引入物理引擎和大规模性能优化，否则很难判断问题来源。

---

# M3：物理与回放

## 3.1 目标

- 在确实需要时，接入轻量物理引擎，支持冲撞、击退、碎片和可破坏掩体。
- 提供输入录制与回放能力，用于调试、演示和回归测试。
- 在 WebGPU 下加入克制的后处理，提升炮口火光和爆炸的表现力。

## 3.2 非目标

- 不追求真实车辆物理、悬挂、履带模拟。
- 不做联网同步、rollback、lockstep。
- 不为物理而物理：如果玩法仍然只需要“坦克撞墙 + 子弹命中”，继续使用现有自研碰撞。

## 3.3 物理引擎决策门

| 需求 | 方案 |
|---|---|
| 坦克撞墙、子弹命中、坦克互相阻挡 | 继续使用自研圆/AABB + 扫掠子弹 |
| 坦克冲撞伤害、击退、碎片、可破坏掩体 | 接入 Rapier 2D |
| 斜坡、起伏地形、悬挂、翻车 | 才考虑 Rapier 3D + 车辆控制器 |

Rapier 2D 的定位：玩法仍在 XZ 平面，渲染仍然是 3D。把游戏 `(x, z)` 映射成物理 `(x, y)`，避免引入完整 3D 物理的复杂度。

## 3.4 Rapier 2D 接入设计

### 目录建议

```text
src/pages/tankGame/common/
├─ physics/
│  ├─ PhysicsWorld.js        # 初始化、step、raycast、事件队列
│  ├─ PhysicsAdapter.js      # 对 ECS 暴露的稳定接口
│  ├─ RapierAdapter.js       # Rapier 2D 实现
│  ├─ layers.js              # collision groups
│  └─ sync.js                # collider handle <-> entity 映射
├─ components/
│  └─ physicsBody.js         # handle、colliderHandle、type
└─ systems/
   ├─ physicsStepSystem.js
   └─ physicsSyncSystem.js
```

### 适配层接口

系统只依赖 `PhysicsAdapter`，不直接依赖 Rapier API：

```js
export class PhysicsAdapter {
  async init() {}
  step(dt) {}
  moveKinematic(entity, dx, dz, yaw) {}
  raycastSegment(x1, z1, x2, z2, mask) { return null; }
  applyRadialImpulse(x, z, radius, strength) {}
  dispose() {}
}
```

这样以后可以在“自研碰撞”和“Rapier 2D”之间切换，或者在无物理环境下跑纯逻辑测试。

### 坐标与角度

- 游戏 `(x, z)` → 物理 `(x, y)`。
- Three 的 `yaw` 绕 Y 轴，Rapier 2D 角度方向相反：通常 `rapierAngle = -yaw`。
- 这个映射必须单独写单测，否则坦克会往反方向转。

### 实体职责划分

| 实体 | 物理角色 | Transform 归属 |
|---|---|---|
| 坦克 | kinematic position-based + character controller | 玩法写入期望移动，物理修正后写回 |
| 子弹 | 不创建刚体，使用 segment raycast | ECS 拥有 |
| 墙/掩体 | fixed collider | 静态 |
| 碎片/木箱 | dynamic rigid body | 物理拥有，`physicsSyncSystem` 写回 ECS |
| 特效 | 不参与物理 | ECS 拥有 |

坦克不建议直接用动态刚体，否则容易被撞飞、打转，街机手感会变得不可控。推荐 kinematic + `KinematicCharacterController`，保留可控移动，同时获得贴墙滑动和不可穿透。

### 系统顺序

```text
Input → AI → TankControl → PhysicsStep → PhysicsSync → BulletRaycast → Combat → Lifetime
```

- `PhysicsStep`：坦克期望位移交给 character controller 修正；动态碎片 step。
- `PhysicsSync`：只把物理拥有的实体写回 `Transform`。
- `BulletRaycast`：子弹从上一位置到当前位置做 segment raycast，命中后结算伤害并销毁子弹。

### 碰撞层

至少区分：

- `TANK`
- `WALL`
- `DEBRIS`
- `BULLET_QUERY`

子弹射线要过滤发射者自己，避免刚出膛就打到自己。

### 异步初始化

Rapier 和 WebGPU 都是异步初始化，可以并行：

```js
await Promise.all([this.renderer.init(), this.physics.init()]);
```

Rapier compat 包会把 WASM 打进 bundle，体积比纯 JS 引擎大，但 `/tankGame` 是路由懒加载，影响可控。

### 销毁与释放

- 实体销毁时同步移除 rigid body / collider。
- 清理 handle 到 entity 的映射。
- `world.reset()` 时重置物理世界或清空动态刚体。
- `Game.dispose()` 时释放物理世界。

### 调试

- 用 `LineLoop` / `LineSegments` 绘制坦克、墙、碎片的碰撞轮廓。
- Debug 面板显示刚体数量、collider 数量、物理 step 耗时。
- 射线命中点用短暂的小球或十字标记。

### 测试

- 坐标/角度映射单测。
- 适配层 mock 测试：系统只依赖接口。
- 浏览器集成测试：坦克不能穿墙、子弹能命中、碎片能被爆炸推动。
- 不要求跨浏览器物理确定性。

## 3.5 Command + Replay

### 目标

- 录制玩家输入，支持确定性回放。
- 用于调试 AI、复现 bug、演示和回归测试。

### Command 模型

```js
{
  tick: 1234,
  moveX: 0.7,
  moveZ: -0.7,
  aimX: 12.5,
  aimZ: -3.2,
  fire: true
}
```

只记录玩家输入；AI 行为由固定种子和固定步长推导。

### 回放流程

1. 开局记录 `seed`、配置版本、关卡 ID。
2. 每个固定 tick 记录玩家输入。
3. 回放时重建世界，按 tick 注入输入。
4. AI 随机数使用带种子的 PRNG（例如 `mulberry32`）。
5. 每 N 个 tick 记录一次状态哈希（玩家位置、敌人数量、血量、分数）。
6. 回放结束对比哈希，发现分叉时标记。

### 确定性边界

- 固定步长 + 同版本 + 同平台可以做到可重复。
- WASM 浮点在不同浏览器/架构上不保证完全一致。
- 不要承诺跨端 lockstep；回放以“同构建运行”为准。

### 文件格式

```json
{
  "version": 1,
  "seed": 20261209,
  "level": "arena-01",
  "fixedStep": 0.0166666667,
  "frames": [
    { "tick": 0, "moveX": 0, "moveZ": 0, "aimX": 0, "aimZ": 1, "fire": false }
  ],
  "checks": [
    { "tick": 600, "hash": "..." }
  ]
}
```

### UI

- 录制状态指示。
- 回放进度条、暂停/继续/倍速。
- Debug 面板显示当前 tick、输入回放状态、哈希是否一致。

## 3.6 WebGPU 后处理

### 使用场景

- 炮口火光和爆炸的 bloom。
- 轻微暗角，不要影响可读性。
- 受击时的短促屏幕边缘发光。

### 实现

使用 r184 的命名：

```js
import { RenderPipeline } from 'three/webgpu';
import { pass } from 'three/tsl';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';

const scenePass = pass(scene, camera);
const glow = bloom(scenePass.getTextureNode(), 0.35, 0.4, 0.9);
pipeline = new RenderPipeline(renderer);
pipeline.outputNode = scenePass.getTextureNode().add(glow);
```

有 pipeline 后使用 `pipeline.render()`，不要同时调用 `renderer.render()`。

### 性能预算

- 后处理只在 M3 后期开启，基础玩法不依赖它。
- 提供画质开关：低/中/高。
- 低画质关闭 bloom，只保留基础光照。

## 3.7 M3 验收标准

- [ ] 物理适配层可插拔，关闭物理时游戏仍可运行。
- [ ] 坦克不能穿墙，撞墙有稳定滑动。
- [ ] 子弹射线命中可靠，没有高速穿透。
- [ ] 爆炸能推动碎片或可破坏掩体（如果启用物理）。
- [ ] 回放能复现同一局输入，哈希在允许范围内一致。
- [ ] 后处理可开关，关闭后帧率明显回升。
- [ ] 单测、构建和浏览器验证通过。

## 3.8 M3 风险

- WASM 包体积和首帧编译卡顿。
- 物理 Transform 与 ECS Transform 双数据源，容易出现同步 bug。
- 角色控制器参数调不好会导致卡墙、抖动。
- 回放跨浏览器不一定完全确定。
- 后处理容易过度，影响画面可读性和帧率。

---

# M4：性能与内容

## 4.1 目标

- 在实体数量增加后保持稳定帧率。
- 增加坦克类型、武器、地图和波次内容。
- 支持移动端基础操作。
- 增加设置、最高分和音频管理。

## 4.2 对象池

优先池化：

- 子弹实体与子弹 Mesh。
- 命中火花、爆炸粒子、伤害数字。
- 临时射线标记。

原则：

- ECS 实体创建很便宜，真正贵的是 Three 对象、材质和 GPU 资源分配。
- 区分“普通对象池”和“GPU 资源池”。
- 预热：开局预创建 64 发子弹、128 个粒子。
- 回收时重置 Transform、Motion、Lifetime、Renderable 状态。

## 4.3 空间网格

当同屏坦克/子弹/碎片数量上升时：

- 用 uniform grid 做碰撞 broad phase。
- 网格大小约 2–4 个世界单位。
- 每帧只重建动态对象所在格子。
- 子弹查询只检查所在格子和相邻格子。
- Debug 面板显示每帧候选对数量。

在实体数少于 100 时，当前 O(n²) 碰撞通常足够；先测量再优化。

## 4.4 Instancing 与批处理

- 子弹、粒子、弹壳使用 `InstancedMesh`。
- 同类型掩体合并几何体或使用 instancing。
- 避免每辆坦克创建独立材质；按阵营/类型共享材质。
- 控制 draw calls，Debug 面板显示 renderer.info。

## 4.5 内容扩展

### 坦克类型

数据驱动配置：

```js
{
  id: 'scout',
  hp: 70,
  speed: 12,
  turretSpeed: 9,
  weapon: { damage: 12, interval: 0.5, bulletSpeed: 38 },
  ai: { preferredRange: 10, fireRange: 20, accuracy: 0.12 }
}
```

建议类型：

- 侦察车：速度快、血少、射速快。
- 重坦：速度慢、血厚、单发伤害高。
- 狙击车：射程远、射速慢、需要预判。
- 自爆车：靠近后爆炸，制造走位压力。

### 武器

- 普通炮弹。
- 散射弹。
- 穿甲弹（对重甲加成）。
- 火箭弹（范围伤害）。
- 地雷/陷阱。

### 地图

- 开阔竞技场。
- 多掩体巷战。
- 中央高价值区域。
- 可破坏掩体地图。

### 波次导演

- 按预算生成敌人，而不是固定数量。
- 每波逐渐增加重坦/狙击车比例。
- 控制同时存活数量，避免同屏过多。
- 波次间短暂补给/回血。

## 4.6 移动端与输入

- 左侧虚拟摇杆移动，右侧拖拽瞄准。
- 触摸开火按钮或自动开火。
- 相机视野和 UI 缩放适配。
- 禁止页面滚动和双击缩放。
- 检测低性能设备，默认关闭阴影/后处理。

## 4.7 设置与存档

- 音效/音乐音量。
- 画质：低/中/高。
- 控制说明。
- 最高分、最远波次、击杀数。
- 使用 `localStorage`，键名带版本号。

## 4.8 音频管理

- 统一 `AudioManager`，不要在系统里直接 new AudioContext。
- 音效池，限制同时播放数量。
- 开火、命中、爆炸、履带声分层。
- 首次用户交互后解锁 AudioContext。
- 失焦/暂停时降低或静音。

## 4.9 性能预算

建议目标：

- 桌面端稳定 60 FPS。
- 同屏 30–50 辆坦克、200 发子弹、300 个粒子。
- 单帧模拟系统总耗时低于 4ms。
- draw calls 控制在 100 以内。
- 首屏加载不阻塞交互，加载遮罩有进度反馈。

## 4.10 M4 验收标准

- [ ] 子弹/粒子不再频繁触发 GC。
- [ ] 同屏 50 辆坦克时帧率稳定。
- [ ] 三种以上坦克类型和两种以上武器可用。
- [ ] 至少两张地图和五波以上战斗。
- [ ] 移动端虚拟摇杆可用。
- [ ] 设置和最高分可以持久化。
- [ ] Debug 面板能显示 FPS、系统耗时、实体数、draw calls。

## 4.11 M4 风险

- 过早优化：没有测量就上空间网格/Instancing，反而增加复杂度。
- 内容扩展导致数值失控，需要配置表和难度曲线。
- 移动端发热和电量消耗。
- 音频资源过多导致加载变慢。

---

# 5. 推荐实施顺序

1. **M3-1**：先做回放（Command + Replay），它不依赖物理引擎，能提升调试效率。
2. **M3-2**：如果需要冲撞/碎片，再接 Rapier 2D；否则跳过。
3. **M3-3**：最后加 WebGPU 后处理，并提供画质开关。
4. **M4-1**：先做对象池，解决子弹和粒子分配。
5. **M4-2**：再做内容扩展（坦克类型、武器、地图、波次）。
6. **M4-3**：实体数量上来后再做空间网格和 Instancing。
7. **M4-4**：最后做移动端、设置和持久化。

原则：每一步都要有 Debug 数据和验收标准，不靠感觉优化。
