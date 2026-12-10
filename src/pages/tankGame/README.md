# Tank Arena

纯前端 3D 坦克游戏，使用 **ECS 架构 + Three.js WebGPU** 实现。当前定位是“可运行的垂直切片 + 可扩展的架构底座”，重点展示 ECS、AI、关卡编排、难度系统和渲染分层。

> 代码位置：`src/pages/tankGame`
>
> 路由入口：`/tankGame`
>
> 首页入口：天王星配置指向 `/tankGame`

---

## 当前状态

| 模块 | 状态 | 说明 |
|---|---|---|
| ECS 内核 | 完成 | World、Component、Query、Command、Event、Scheduler、FixedLoop |
| 渲染 | 完成 | WebGPU、斜视角正交相机、阴影、ACES、程序化英雄坦克 |
| 玩家玩法 | 完成 | WASD 移动、鼠标瞄准、左键开火、暂停/重开 |
| 敌方 AI | 完成 | 感知、FSM、Steering、A*、掩体绕行、卡住检测 |
| 难度系统 | 完成 | 新兵 / 老兵 / 王牌，数值、预判、集火人数、出生保护 |
| 关卡编排 | 完成 | LevelDocument、阶段 FSM、波次导演、目标追踪 |
| 视觉 V1 | 完成 | 英雄坦克 PBR 材质、三点光照、ACES 色调映射 |
| GLB 接口 | 预留 | ModelRegistry + 模型定义，当前 fallback 程序化模型 |
| Debug | 完成 | F3 面板、系统耗时、AI 状态、波次、碰撞体线框 |
| 测试 | 完成 | 31 个 Vitest 单测，生产构建通过 |

尚未完成：战斗特效、音效、完整动画、正式 GLB 资产、移动端操作、对象池和空间网格。

---

## 快速开始

```bash
npm run dev
```

打开：

```text
http://localhost:8088/tankGame
```

常用 URL 参数：

| 参数 | 示例 | 作用 |
|---|---|---|
| `difficulty` | `?difficulty=recruit` | 指定初始难度：`recruit` / `veteran` / `ace` |
| `debug` | `?debug=1` | 打开 Debug 面板 |
| `webgl` | `?webgl=1` | 强制 WebGL 后端，仅用于本地调试 |

> WebGPU 需要 HTTPS 或 `localhost`。通过局域网 IP 的 HTTP 访问时，浏览器可能不提供 WebGPU。

---

## 操作

| 输入 | 行为 |
|---|---|
| `WASD` / 方向键 | 移动坦克 |
| 鼠标移动 | 炮塔瞄准 |
| 鼠标左键 | 开火 |
| `Esc` | 暂停 / 继续 |
| `F3` | 显示 / 隐藏 Debug 面板 |
| 顶部按钮 | 暂停、重开、更换难度、调试 |

---

## 架构速览

```text
Vue 页面壳（index.vue）
        ↓
Game（装配与生命周期）
        ↓
World + Scheduler + GameLoop + StateMachine
        ↓
Simulation Systems
  Input → Level → AI → TankControl → Movement
        → Collision → Combat → Lifetime
        ↓
Render Systems
  RenderSync → HUD
        ↓
GameRenderer（WebGPU / Three.js）
```

核心原则：

- ECS 组件只存纯数据，系统只读写组件。
- AI 只写 `Input`，和玩家共用同一套移动/战斗系统。
- 关卡导演负责“什么时候刷什么”，单体 AI 负责“怎么打”。
- 渲染层不持有玩法状态；Transform 由 ECS 决定。
- 难度通过数据修正作用到生成和 AI 参数，不散落 `if (difficulty)`。
- 所有可调数值尽量集中在配置和数据表。

---

## 目录结构

```text
src/pages/tankGame/
├─ index.vue                 # 页面壳、HUD、难度菜单、Debug 面板
├─ README.md                 # 本文档
├─ common/
│  ├─ Game.js                # 游戏装配、状态机、胜负、HUD/Debug
│  ├─ config.js              # 集中数值配置
│  ├─ difficulty.js          # 三档难度配置
│  ├─ core/                  # ECS 内核、循环、调度、事件、随机、状态机
│  ├─ components/            # 纯数据组件
│  ├─ systems/               # 输入、关卡、AI、移动、碰撞、战斗、渲染同步
│  ├─ ai/                    # 兵种、行为配置、感知、FSM、Steering、A*
│  ├─ level/                 # 关卡文档、关卡导演、波次导演、目标追踪
│  ├─ render/                # WebGPU 渲染、英雄坦克、模型注册表
│  ├─ input/                 # 键鼠输入适配
│  ├─ factories/             # 玩家、敌人、子弹生成
│  ├─ utils/                 # 数学、几何、AABB、线段检测
│  ├─ __tests__/             # Vitest 单测
│  └─ docs/                  # 架构、AI、关卡、视觉、测试、路线图
```

---

## 文档索引

- [架构设计](docs/architecture.md)
- [AI 与关卡编排](docs/ai-and-level.md)
- [视觉与 GLB 接入](docs/visuals.md)
- [测试与调试](docs/testing.md)
- [路线图](docs/roadmap.md)
- [M3 / M4 详细路线图](docs/roadmap-m3-m4.md)

---

## 技术栈

- Vue 3 + Vite
- Three.js `three/webgpu`
- Vitest
- 浏览器原生 WebGPU
- 无后端、无网络依赖

---

## 已知限制

- 目前只有一张平地竞技场和一套关卡模板。
- 敌方坦克仍是低模 fallback，正式 GLB 资产尚未接入。
- 缺少音效、炮口火光、命中火花、震屏等战斗反馈。
- 没有对象池、空间网格和 Instancing，实体数量增大后需要优化。
- 没有移动端虚拟摇杆。
- AI 为规则驱动，不包含大模型或强化学习。
