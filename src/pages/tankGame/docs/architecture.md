# 架构设计

本文描述坦克游戏的运行架构、ECS 内核、系统顺序、数据流和扩展点。

---

## 1. 设计目标

- **可运行**：打开页面即可完成移动、瞄准、开火、战斗、胜负和重开。
- **可扩展**：新增兵种、难度、关卡、系统时尽量不改核心。
- **可测试**：核心逻辑不依赖 WebGL/WebGPU、Vue 或真实帧率。
- **可观测**：F3 Debug 面板能看到实体、系统耗时、AI 状态和波次。
- **可替换**：渲染、AI 决策、物理和模型资产都留有替换接口。

---

## 2. 分层

```text
┌──────────────────────────────────────────┐
│ Vue 页面壳（index.vue）                   │
│ HUD、难度菜单、暂停/结算、Debug 面板       │
└────────────────────┬─────────────────────┘
                     │ 事件 / 状态回调
┌────────────────────▼─────────────────────┐
│ Game（装配层）                            │
│ 创建 World/Renderer/Input/Scheduler/Loop   │
│ 注册系统、管理状态机、胜负、HUD/Debug       │
└────────────────────┬─────────────────────┘
                     │
┌────────────────────▼─────────────────────┐
│ ECS Runtime                              │
│ World + Components + Systems + Events     │
│ Scheduler + FixedStep GameLoop            │
└───────┬──────────────┬──────────────┬─────┘
        │              │              │
┌───────▼─────┐ ┌──────▼──────┐ ┌─────▼─────────┐
│ AI 层       │ │ 关卡编排层   │ │ 渲染层         │
│ 感知/FSM    │ │ LevelDocument│ │ WebGPU/Three  │
│ Steering/A* │ │ Director     │ │ PBR/光照/模型 │
└─────────────┘ └─────────────┘ └───────────────┘
```

关键边界：

- `core/`、`components/`、`ai/`、`level/`、`systems/` 不依赖 Vue。
- 只有 `render/` 和 `GameRenderer` 依赖 Three.js。
- `index.vue` 只负责 DOM、HUD、菜单和生命周期，不直接操作 Three 对象。
- 玩法状态由 ECS 持有，渲染层通过 `renderSyncSystem` 单向读取。

---

## 3. ECS 内核

目录：`common/core/`

| 文件 | 职责 |
|---|---|
| `component.js` | `defineComponent`，组件工厂 |
| `world.js` | 实体、组件存储、查询缓存、命令缓冲、事件队列、随机种子 |
| `events.js` | 简单事件队列 |
| `scheduler.js` | 系统注册、排序、更新、耗时统计 |
| `loop.js` | 固定步长循环、累加器、最大子步、渲染 alpha |
| `stateMachine.js` | 游戏状态机 |
| `random.js` | `mulberry32` 带种子随机数 |

### World

`World` 负责：

- `createEntity()` / `destroy(entity)`
- `add/get/remove/has`
- `query(...components)`，带版本缓存
- `spawn(fn)` / `deferDestroy(entity)` 命令缓冲
- `flush()` 应用结构变更
- `events` 事件队列
- `meta` 存放玩家实体、得分、难度、关卡运行时
- `random()` 带种子随机数

结构变更（创建/销毁实体、增删组件）必须走命令缓冲，不能在系统遍历 Query 时直接改结构。

### Scheduler

每个系统是一个对象：

```js
{
  name: 'ai',
  phase: 'simulate' | 'render',
  order: 10,
  update(world, dt, frameTime) {}
}
```

`Scheduler` 按 `phase` 和 `order` 排序，并在每次系统更新后调用 `world.flush()`。

### GameLoop

- 固定步长：默认 `1/60`。
- 累加器 + 最大子步，避免死亡螺旋。
- 渲染使用 `alpha` 做插值。
- 由 `WebGPURenderer.setAnimationLoop` 驱动。

---

## 4. 组件

目录：`common/components/index.js`

| 组件 | 关键字段 | 用途 |
|---|---|---|
| `Transform` | `x/y/z/yaw`、`prev*` | 位置、朝向、渲染插值 |
| `Motion` | `vx/vz/maxSpeed/accel` | 移动速度与加速度 |
| `Input` | `moveX/moveZ/aimX/aimZ/fire` | 玩家和 AI 共用的控制面 |
| `Turret` | `yaw/prevYaw/turnSpeed` | 独立炮塔转向 |
| `Tank` | `team/alive` | 阵营与存活 |
| `Health` | `hp/maxHp/invulnTimer` | 血量与出生保护 |
| `Weapon` | `cooldown/interval/damage/bulletSpeed/spread` | 开火与散布 |
| `Projectile` | `owner/team/damage` | 子弹归属 |
| `Collider` | `radius/layer` | 圆形碰撞体 |
| `Lifetime` | `ttl` | 子弹寿命 |
| `AI` | 状态、感知、路径、计时 | 敌方 AI 运行时数据 |
| `Renderable` | `kind/color/variant/modelId` | 渲染类型、颜色、模型 ID |

组件只存纯数据。除 `AI` 的路径数组外，不存放 Three 对象、Vue 响应式对象或 DOM 引用。

---

## 5. 系统顺序

### 模拟阶段

| order | 系统 | 职责 |
|---|---|---|
| 0 | `inputSystem` | 键鼠/屏幕坐标 → 玩家 `Input` |
| 5 | `levelSystem` | 推进关卡导演：阶段、刷怪、胜负 |
| 10 | `aiSystem` | 感知、FSM、Steering、A*、瞄准/开火 |
| 20 | `tankControlSystem` | `Input` → 车体速度、炮塔朝向、无敌计时 |
| 30 | `movementSystem` | 积分 `Transform`，记录 `prev*` |
| 40 | `collisionSystem` | 坦克分离、掩体推出、子弹扫掠命中 |
| 50 | `combatSystem` | 冷却、生成子弹、散布 |
| 60 | `lifetimeSystem` | ttl、越界清理 |

### 渲染阶段

| order | 系统 | 职责 |
|---|---|---|
| 0 | `renderSyncSystem` | 用 `alpha` 插值写入 Object3D |
| 10 | `hudSystem` | 10Hz 推送 HUD 数据 |

### 顺序原则

- 输入先写 `Input`。
- 关卡导演先于 AI，保证新刷敌人能在同一 tick 被 AI 看到。
- AI 只写 `Input`，不直接改 `Transform`。
- 移动积分后再做碰撞修正。
- 战斗只生成子弹，伤害结算在碰撞系统。
- 渲染阶段只读 ECS，不回写玩法状态。

---

## 6. 帧数据流

```text
键盘/鼠标
  → KeyboardMouseInput
  → inputSystem
  → Input

levelSystem
  → LevelDirector / WaveDirector
  → createEnemy

aiSystem
  → Perception → FSM → Steering/A*
  → Input

tankControlSystem
  → Motion + Turret

movementSystem
  → Transform

collisionSystem
  → 伤害 / kill / deferDestroy

combatSystem
  → 生成子弹

lifetimeSystem
  → 清理

renderSyncSystem
  → Object3D

hudSystem
  → Vue HUD
```

---

## 7. 玩家与敌人

目录：`common/factories/index.js`

### 玩家

- `createPlayer`：Transform、Motion、Input、Turret、Tank、Health、Weapon、Collider、Renderable。
- `Renderable.variant = 'hero'`，`modelId = 'hero'`。
- 出生保护由难度写入 `Health.invulnTimer`。

### 敌人

- `createEnemy(world, archetypeId, spawn)`。
- 数值来自 `ai/archetypes.js`，再乘以难度修正。
- AI 组件写入兵种、行为模式、感知参数、巡逻点和路径。
- `Renderable.modelId` 使用兵种 ID，方便以后替换 scouter/heavy/sniper 模型。

### 子弹

- `createBullet`：Transform、Motion、Projectile、Collider、Lifetime、Renderable。
- 方向由炮塔朝向 + `weapon.spread` 决定。
- 子弹不参与 AI，不创建物理刚体。

---

## 8. Game 生命周期

`Game` 是装配层，不承载具体玩法规则。

### 状态机

```text
boot → menu → playing → paused / victory / defeat
```

- `menu`：显示难度选择，循环停止，渲染一帧静态场景。
- `playing`：启动固定步长循环。
- `paused`：停止循环，保留场景。
- `victory` / `defeat`：停止循环，显示结算。
- `start(difficulty)`：设置难度、重置关卡、进入 playing。
- `openMenu()`：停止循环，返回难度菜单。
- `restart()`：同难度重开。

### 胜负

- 玩家死亡：`Game.consumeEvents` 处理 `kill` 事件，标记关卡失败并进入 `defeat`。
- 关卡完成：`LevelDirector` 进入 `end` 阶段，`world.meta.level.isComplete()` 为真后进入 `victory`。
- 不再用“场上敌人数量为 0”直接判定胜利，避免开局空场误判。

---

## 9. 渲染架构

目录：`common/render/`

### GameRenderer

负责：

- 创建 `WebGPURenderer`、Scene、OrthographicCamera。
- 光照、阴影、ACES 色调映射。
- 地面、墙体、掩体。
- 坦克/子弹 Object3D 的创建与回收。
- 相机跟随、屏幕坐标到地面射线。
- 模型注册表和 GLB fallback。

### 插值

- `Transform` 保存 `prev*`。
- `renderSyncSystem` 用 `alpha` 在上一 tick 和当前 tick 之间插值。
- 物理/逻辑固定 60Hz，渲染可以高于 60Hz。

### 英雄坦克

- 玩家使用 `createHeroTankObject`。
- 车体、履带、轮组、炮塔、炮管、车灯分层。
- PBR 材质按装甲、深色装甲、橡胶、金属、强调色分组。
- `barrel` 节点已预留后坐动画。

### 模型注册表

目录：`common/render/models/`

- `TankModelRegistry`：GLB 加载、克隆、节点查找、fallback。
- `tankModelDefinitions.js`：模型 ID、URL、缩放、朝向、节点名。
- 当前所有 URL 为空，使用程序化模型。
- 以后只需要填 URL，不改 ECS。

详见 [视觉与 GLB 接入](visuals.md)。

---

## 10. 测试与可观测性

- 31 个 Vitest 单测覆盖 ECS、循环、状态机、AI、难度、关卡。
- `Scheduler` 记录每个系统 `lastMs` / `avgMs`。
- Debug 面板显示 FPS、后端、难度、集火上限、关卡阶段、波次、敌人状态、路径点、实体组件。
- 碰撞体线框通过贴地圆环显示。

详见 [测试与调试](testing.md)。

---

## 11. 扩展点

### 新增兵种

1. 在 `ai/archetypes.js` 添加数值、武器、感知、行为 ID。
2. 如需新行为，在 `ai/profiles.js` 添加 profile。
3. 在 `render/models/tankModelDefinitions.js` 添加模型 ID。
4. 在关卡模板中使用新兵种 ID。

### 新增关卡或波次

1. 在 `level/levelDocument.js` 的 `LEVEL_TEMPLATES` 添加阶段和波次。
2. 或从 JSON 生成同样结构的 `LevelDocument`。
3. `LevelDirector` / `WaveDirector` 不需要改。

### 新增系统

1. 创建 `defineSystem({ name, phase, order, update })`。
2. 注册到 `Game.init` 的 `scheduler.add(...)`。
3. 用 Debug 面板确认顺序和耗时。

### 替换渲染或物理

- 渲染层通过 `GameRenderer` 封装，玩法不直接依赖 Three。
- 物理尚未接入；M3 文档给出了 `PhysicsAdapter` 接口和 Rapier 2D 方案。
