# AI 与关卡编排

本文描述敌方 AI、难度系统和关卡导演的运行方式。

---

## 1. AI 总体分层

```text
感知 Perception
    ↓
决策 FSM
    ↓
执行 Steering / Pathfinding / Aim
    ↓
写 Input
    ↓
tankControl / movement / combat
```

AI 不直接改 `Transform`、不直接生成子弹、不直接播放动画。玩家和 AI 共用同一套移动和战斗系统，只是输入来源不同。

目录：`common/ai/`

| 文件 | 职责 |
|---|---|
| `archetypes.js` | 兵种数值、武器、感知、行为 ID |
| `profiles.js` | 行为模式参数与难度修正 |
| `perception.js` | 距离、视野角、视线遮挡、最后可见点 |
| `fsm.js` | 高层状态机 |
| `steering.js` | seek/arrive/strafe/separation/避障 |
| `pathfinding.js` | 网格 A*、最近可走格、路径平滑 |

---

## 2. 兵种数据

当前三种敌人：

| 兵种 | 定位 | 特点 |
|---|---|---|
| `scout` 侦察车 | 骚扰 | 速度快、血量低、射速快、散布大 |
| `heavy` 重坦 | 正面压力 | 速度慢、血厚、单发伤害高 |
| `sniper` 狙击车 | 远程压制 | 射程远、射速慢、精度高 |

兵种只描述数据，不写行为代码。`createEnemy` 读取兵种后乘难度修正，写入组件。

---

## 3. 行为模式

当前三种 profile：

| profile | 偏好距离 | 行为特征 |
|---|---|---|
| `harasser` | 近中距离 | 侧移多、压迫感强 |
| `anchor` | 中距离 | 稳定推进、较少侧移 |
| `ambusher` | 远距离 | 保持距离、依赖掩体 |

`resolveProfile(profileId, difficulty)` 会把基础 profile 和难度修正合并：

- `preferredRange`
- `fireRange`
- `retreatHp`
- `strafeBias`
- `weights.seek / separation / avoid`

结果按 `profileId + difficultyId` 缓存，避免每帧创建新对象。

---

## 4. 感知

`perception.js` 每次 think 更新：

- 玩家是否存在、是否存活。
- 与玩家的距离。
- 炮塔视野角内的方向差。
- 从 AI 到玩家的线段是否被掩体挡住。
- 最后可见位置、丢失时间。
- 首次发现玩家时的反应延迟。

视野使用**炮塔朝向**，所以车体侧移时炮塔仍然可以盯着玩家。

---

## 5. 状态机

`fsm.js` 状态：

| 状态 | 行为 |
|---|---|
| `patrol` | 在出生点附近巡逻，随机选点 |
| `chase` | 有视线但距离远，向玩家推进 |
| `attack` | 在射程内，保持距离并侧移、开火 |
| `search` | 丢失视线，前往最后可见点搜索 |
| `retreat` | 低血量时拉开距离，带冷却避免反复进出 |

转移原则：

```text
patrol → chase → attack
attack/chase → search（丢失视线）
search → patrol（搜索超时）
任意 → retreat（低血量）
retreat → attack/chase（撤退结束）
```

状态切换只做三件事：改状态、重置计时、清空路径。

---

## 6. 移动执行

`steering.js` 将状态转成期望移动：

- `seek`：朝目标移动。
- `arrive`：接近目标时减速。
- `strafe`：攻击时绕玩家侧移。
- `separation`：和附近坦克保持距离。
- `obstacleAvoidance`：靠近掩体时施加反向力。

多个力按 profile 权重加权，归一化后写入 `Input.moveX / moveZ`。

---

## 7. A* 寻路

`pathfinding.js`：

- 1.5 米粗网格。
- 8 方向移动。
- 斜向移动不能穿过两个阻塞格的夹角。
- 起点/终点被占时找最近可走格。
- 路径平滑，减少折线。
- 每次重算路径按出生点错开，避免所有 AI 同帧寻路。

AI 只在需要时寻路：

- `chase` 且没有视线。
- `search`。
- `patrol`。

有视线时直接朝玩家方向移动，不绕网格。

---

## 8. 卡住检测

`aiSystem` 每 think 检查实际位移：

- 想移动但位移过小 → 累加 `stuckTimer`。
- 超过阈值 → 清空路径、立即重算、反向侧移。

这能缓解 AI 被友军或掩体夹角卡住的情况。

---

## 9. 难度系统

配置：`common/difficulty.js`

| 维度 | 新兵 | 老兵 | 王牌 |
|---|---|---|---|
| 敌人数 | 4 | 6 | 10 |
| 血量倍率 | 0.8 | 1 | 1.15 |
| 伤害倍率 | 0.7 | 1 | 1.2 |
| 开火间隔倍率 | 1.3 | 1 | 0.8 |
| 散布倍率 | 1.6 | 1 | 0.6 |
| 视野倍率 | 0.85 | 1 | 1.15 |
| 反应时间倍率 | 1.5 | 1 | 0.7 |
| 预判强度 | 0 | 0.5 | 1 |
| 同时开火人数 | 1 | 2 | 3 |
| 玩家受伤倍率 | 0.75 | 1 | 1.15 |
| 出生保护 | 2s | 1s | 0s |
| 思考间隔 | 0.22s | 0.15s | 0.1s |
| 重算路径间隔 | 0.9s | 0.6s | 0.4s |

### 集火槽位

`aiSystem` 每帧计算一次攻击候选：

1. 筛选有视线且在射程内的敌人。
2. 按距离排序。
3. 前 `maxAttackers` 个获得开火权限。
4. 其余敌人继续走位，但 `input.fire = false`。

这样新兵不会多辆同时集火，王牌会形成交叉火力。

### 预判

`updateAim` 按子弹飞行时间估算玩家未来位置，再乘以难度 `prediction`：

```text
新兵 0 → 不预判
老兵 0.5 → 半预判
王牌 1 → 全额预判
```

---

## 10. 关卡编排

目录：`common/level/`

```text
LevelDocument
    ↓ compile/load
LevelDirector（阶段 FSM）
    ↓
WaveDirector（刷怪与清波）
    ↓
createEnemy → ECS → AISystem
```

### LevelDocument

结构：

```js
{
  version: 1,
  id: 'arena-veteran',
  name: '废弃车站',
  spawns: {
    player: { x, z, yaw },
    enemies: [ { x, z, yaw } ]
  },
  phases: [
    { id: 'intro', type: 'wait', label: '部署', duration: 1.5, next: 'wave-1' },
    { id: 'wave-1', type: 'wave', label: '第 1 波 · 侦察接触', wave: { ... }, next: 'intermission-1' },
    { id: 'intermission-1', type: 'wait', label: '休整', duration: 3, next: 'wave-2' },
    { id: 'victory', type: 'end', label: '区域清除', result: 'victory' }
  ],
  enemyCount: 6
}
```

每个 wave：

```js
{
  id: 'wave-1',
  composition: ['scout', 'scout'],
  spawns: [0, 1],
  spawnInterval: 0.4,
  startDelay: 0
}
```

### 阶段类型

| 类型 | 行为 |
|---|---|
| `wait` | 倒计时结束后走 `next` |
| `wave` | 启动 WaveDirector，清空后走 `next` |
| `end` | 写入胜负结果 |

### 当前关卡模板

`buildLevelDocument(difficulty)` 使用显式模板：

| 难度 | 波次 | 敌人总数 | 阶段 |
|---|---|---|---|
| 新兵 | 2 | 4 | 侦察接触 → 掩体推进 |
| 老兵 | 3 | 6 | 侦察接触 → 掩体推进 → 远程压制 |
| 王牌 | 4 | 10 | 追加“王牌登场”高潮波 |

当前模板：

- 新兵：2 侦察车 → 重坦 + 侦察车，休整 5 秒。
- 老兵：2 侦察车 → 重坦 + 侦察车 → 狙击车 + 侦察车，休整 3 秒。
- 王牌：在老兵基础上追加“重坦 + 狙击车 + 2 侦察车”高潮波，休整 2 秒。

### WaveDirector

- 维护待刷队列、生成间隔、已生成数量、存活集合。
- 每帧按间隔生成敌人。
- 新敌人生成后设置最后可见点，状态设为 `chase`。
- 本波全部生成且存活集合为空 → `isCleared = true`。

### ObjectiveTracker

- `victory` / `defeat` / `null`。
- 玩家死亡时 `markDefeat`。
- 关卡进入 `end` 阶段时写 `victory`。
- `Game.consumeEvents` 检查 `isComplete()` 后进入结算。

---

## 11. 如何新增内容

### 新增兵种

1. `ai/archetypes.js` 添加数据。
2. `ai/profiles.js` 选择或新增行为模式。
3. `render/models/tankModelDefinitions.js` 添加模型 ID。
4. 在关卡模板的 wave.composition 中使用新 ID。

### 新增波次

修改 `level/levelDocument.js` 的 `LEVEL_TEMPLATES`：

```js
{
  label: '第 4 波 · 王牌登场',
  composition: ['heavy', 'sniper', 'scout', 'scout'],
  spawns: [0, 1, 2, 3],
  spawnInterval: 0.35,
}
```

### 新增关卡

后续可以把 `LEVEL_TEMPLATES` 抽成 JSON 文件，运行时加载同样结构的 `LevelDocument`。`LevelDirector` 和 `WaveDirector` 不需要改。

---

## 12. 已知限制

- AI 是规则驱动，不包含大模型或强化学习。
- 没有 Squad 协同、掩体预约、侧翼包抄等高级行为。
- 没有动态难度导演，难度只在开局生效。
- 关卡模板仍写在代码里，尚未接入地图/波次编辑器。
- A* 是粗网格，复杂地形或大量单位时需要 flow field 或空间索引。
