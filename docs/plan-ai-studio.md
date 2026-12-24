# AI 工作台开发计划（`src/pages/aiStudio`）

> 状态：规划稿，未开始实现
> 更新：2026-12-24
> 关联文档：[排位编排台](./plan-plot-board.md) · [跨页与平台](./plan-platform.md)

---

## 1. 背景与目标

作品集现有 8 个页面覆盖了 3D 渲染、GIS、低代码、脚手架、游戏引擎等方向，但**没有任何与大模型交互的能力**。本页用于补齐这一维度，并且必须避开“聊天框 + 生成整页 HTML”的同质化做法。

一句话定位：

> **不是聊天框，而是“AI 优先的页面编辑器”**：说一句话 → 得到结构化补丁 → 看差异 → 一键接受 → 随时撤销。

核心主张：**生成补丁，不生成整页**。让模型的输出进入既有的文档约束体系，而不是绕过它。

### 1.1 成功标准

1. HR 无需任何 key、无需网络请求，打开即可看完完整的 AI 交互链路。
2. 技术面试官能追问“为什么不会冲突”“失败了怎么办”“token 怎么控制”，页面上都有答案。
3. 每一条 AI 改动都能在现有历史面板里撤销。
4. 公开仓库不包含任何密钥；线上仅在输入当日口令后可真实调用。

### 1.2 读者

- 主要：国内企业 HR / 前端面试官。
- 次要：同行评审，关注实现取舍。

---

## 2. 范围

### 2.1 本页要做

- 三种任务：生成区块、修改选中节点、解释当前结构。
- 流式结构化预览、补丁差异预览、接受/拒绝/撤销。
- 三层校验与自动修复，失败路径可视化。
- 四种 provider：回放、口令实时、BYOK、Mock。
- 指标面板：首 token 延迟、总耗时、token 数、重试次数。
- 与技术档案入口。

### 2.2 本页不做

- 整页从零生成（只做区块）。
- 多步自主 Agent（只做单步工具调用）。
- 代码生成（只产出 DSL，不做“AI 写 Vue”）。
- 长对话记忆（仅保留最近两轮 + 摘要）。
- 账号体系、逐人审计。
- 移动端适配。
- 域名、备案、贴图降级（按当前决策搁置）。

---

## 3. 已冻结决策

| 决策 | 结论 |
|---|---|
| 首页入口 | 金星（`venus`） |
| 路由 | 目录 `aiStudio`，生成路径 `/aistudio`；首页链接用 `/aiStudio`（vue-router 默认大小写不敏感） |
| 页面形态 | 复用 `EditorShell`，新增可选 Copilot 插槽，不传参时行为不变 |
| 面板位置 | 底部可拖拽抽屉，左对话 / 右差异 |
| 默认模式 | 回放（replay） |
| 实时模式 | 口令校验通过后可用，每次请求扣一次额度 |
| 备用模式 | BYOK，key 仅存内存，刷新即失效 |
| 口令规则 | 当日有效 + 固定额度（默认 3 次）；额度耗尽立即失效；次日零点未用完也失效 |
| 密钥存放 | 开发期本地环境变量；线上在服务端运行时；仓库内只有 `.env.example` |
| AI 唯一写入口 | `apply.js` → `editor/commands.js` → `DocumentStore` |

---

## 4. 体验设计与演示脚本

### 4.1 首屏

- 画布占据主区域，底部只有一条收起状态的输入条：`描述你想生成的区块…`
- 右上角模式标识：`回放演示` / `实时`，点击展开模式切换。
- 首次进入显示一次引导：「这是回放，点这里输入口令可真实体验」。

### 4.2 四幕演示

| 幕 | 操作 | 观众看到 | 证明的能力 |
|---|---|---|---|
| 1（0–30s） | 空画布输入“做一个活动报名页，含手机号和提交按钮” | 结构化卡片逐字段出现 → 差异预览 → 接受 → 画布出现，历史 +1 | 流式解析、补丁应用、可撤销 |
| 2（30–60s） | 选中卡片，输入“标题改深色，按钮换主色” | 差异只有两行，其他节点不动 | 局部修改、上下文裁剪 |
| 3（60–90s） | 打开“注入失败”开关再生成 | 首次 JSON 截断 → 自动重试 → 第二次成功 → 修复抽屉列出原因 | 校验与修复闭环 |
| 4（90–120s） | 撤销回生成前，再重做；打开指标面板 | 文档回到原状；token/耗时/重试可见 | 命令历史、成本意识 |

### 4.3 观众可能追问的点与页面答案

| 追问 | 页面上的答案位置 |
|---|---|
| 模型乱编组件怎么办 | 补丁旁显示“已校验 N 个组件”，失败项标红并说明原因 |
| 生成时我改了文档怎么办 | 拒收提示“文档已变更，请重新生成” |
| 花费多少 | 指标面板：tokens、耗时、模型、重试次数 |
| 没有 key 能看吗 | 默认回放，完全离线可跑 |

---

## 5. 总体架构

```
┌──────────────────────────────────────────────────────┐
│ CopilotPanel（对话 / 差异 / 指标 / 修复抽屉）          │
└───────────────▲──────────────────────┬───────────────┘
                │ 会话状态              │ 用户动作
┌───────────────┴──────────────────────▼───────────────┐
│ session/store：模式、消息、待确认补丁、错误            │
└───────────────▲──────────────────────┬───────────────┘
                │ 事件流                │ 请求
┌───────────────┴──────────────────────▼───────────────┐
│ copilot：context → prompt → stream → patch → validate │
│          → repair → apply → diff → metrics            │
└───────────────▲──────────────────────┬───────────────┘
                │ 统一事件协议          │
┌───────────────┴──────────────────────▼───────────────┐
│ providers：replay / live / byok / mock                │
└──────────────────────────────────────────────────────┘
                           │ apply
┌──────────────────────────▼───────────────────────────┐
│ lowCode core：commands → DocumentStore → Renderer     │
└──────────────────────────────────────────────────────┘
```

三条硬边界：

1. `copilot` 只读文档快照，写操作一律转成命令。
2. `providers` 只产出事件流，不知道文档结构。
3. `EditorShell` 只负责装配与插槽，不包含 AI 逻辑。

---

## 6. 文件级清单

### 6.1 新增文件

| 路径 | 职责 | 依赖 | 对外导出 |
|---|---|---|---|
| `src/pages/aiStudio/index.vue` | 页面入口：装载组件库、渲染 EditorShell 并传入 Copilot 插槽 | EditorShell、registry、widgets | 无（路由页） |
| `common/providers/index.js` | provider 工厂：按模式创建 | 四个 provider 实现 | `createProvider(options)` |
| `common/providers/events.js` | 事件类型常量、合法性校验 | 无 | 类型常量、`assertEvent` |
| `common/providers/replay.js` | 读取 fixture，按时间轴回放 | fixtures/loader、events | `createReplayProvider` |
| `common/providers/live.js` | 请求 `/api/ai`，携带会话 token，解析 SSE | events、session | `createLiveProvider` |
| `common/providers/byok.js` | 浏览器直连，key 来自内存 | events、session/key | `createByokProvider` |
| `common/providers/mock.js` | 单测与离线开发用固定流 | events | `createMockProvider` |
| `common/copilot/context.js` | 装配上下文：选中子树、兄弟摘要、契约、字段、最近对话 | model 读取、manifest 摘要 | `buildContext(input)` |
| `common/copilot/budget.js` | token 预算分配、超限裁剪 | 无 | `planBudget`、`trim` |
| `common/copilot/prompt.js` | 三种任务的提示模板 | budget、constants | `buildMessages(task, ctx)` |
| `common/copilot/stream.js` | 增量 JSON 解析与流式状态机 | events | `createStreamParser` |
| `common/copilot/patch.js` | 补丁结构、`baseVersion`、op 归一化 | 无 | `normalizePatch`、`checkBase` |
| `common/copilot/validate.js` | 结构 / 语义 / 业务三层校验 | registry、manifest、patch | `validatePatch` |
| `common/copilot/repair.js` | 错误回喂、重试上限、降级为草稿 | validate、prompt | `repairLoop` |
| `common/copilot/apply.js` | 补丁 → 命令，唯一写入口 | editor/commands | `applyPatch` |
| `common/copilot/diff.js` | 按节点 id 的树 diff | 无 | `diffNodes` |
| `common/copilot/metrics.js` | 指标累计与快照 | 无 | `recordUsage`、`snapshot` |
| `common/session/store.js` | 会话状态机 | providers、copilot | `createSession` |
| `common/session/key.js` | BYOK key 的内存持有与清除 | 无 | `setKey`、`clearKey`、`hasKey` |
| `common/fixtures/manifest.js` | fixture 索引与版本信息 | 无 | `FIXTURES`、`getFixture` |
| `common/fixtures/loader.js` | 懒加载 JSONL | manifest | `loadFixture(id)` |
| `components/CopilotPanel.vue` | 抽屉容器与三视图切换 | 子组件 | props：`session` |
| `components/MessageList.vue` | 流式消息、骨架、滚动跟随 | session | props：`messages` |
| `components/PatchPreview.vue` | 差异列表、逐条接受/拒绝 | diff、apply | props：`changes`，emit `accept`/`reject` |
| `components/RepairDrawer.vue` | 修复过程可视化 | metrics | props：`attempts` |
| `components/MetricsPanel.vue` | token / 耗时 / 模型 / 重试 | metrics | props：`snapshot` |
| `components/ModeSwitch.vue` | 回放 / 实时 / BYOK 切换 | session | emit `change` |
| `components/KeyDialog.vue` | 口令与 key 输入、连接自检、清除 | providers/live、byok | emit `submit`/`clear` |
| `common/__tests__/*.spec.js` | 纯函数单测 | vitest | 无 |
| `__tests__/smoke.spec.js` | 回放链路冒烟 | 全部 | 无 |

### 6.2 需要修改的现有文件

| 路径 | 改动 | 风险 |
|---|---|---|
| `src/pages/lowCode/editor/EditorShell.vue` | 新增 `copilot` 可选 prop；提供插槽并暴露 `{ store, history, commands, selection, registry }` | 布局回归、快捷键冲突 |
| `vite.config.js` | `Pages.exclude` 增加 `**/aiStudio/components/**` | 误把组件注册为路由 |
| `src/pages/home/common/data/planets.js` | 金星 `page` 指向 `/aiStudio` | 无 |
| `src/pages/home/common/data/projects.js` | 新增 `venus` 项目文案 | 无 |
| `.env.example` | 追加变量清单 | 无 |
| `.gitignore` | 确认 `.env*` 已忽略 | 密钥泄露风险 |

### 6.3 工程约定

- 注释使用中文；`copilot/` 每个模块入口写清“输入 / 输出 / 失败分支”。
- `common/` 下不得 import Vue 组件；`components/` 不得直接操作文档。
- 不跨页引用除 `lowCode/core` 与 `lowCode/editor` 之外的实现。

---

## 7. 数据契约

### 7.1 统一事件协议

所有 provider 产出同一套事件，UI 不区分来源。

| 字段 | 类型 | 说明 |
|---|---|---|
| `type` | `start` / `delta` / `tool` / `usage` / `error` / `done` | 事件类型 |
| `t` | number | 相对开始的毫秒时间戳（回放用） |
| `data` | object | 见下表 |

| 类型 | data 内容 |
|---|---|
| `start` | `{ model, mode, fixtureVersion? }` |
| `delta` | `{ text }`（JSON 文本片段） |
| `tool` | `{ name, input, output }`（如读取契约、查询字段） |
| `usage` | `{ inputTokens, outputTokens }` |
| `error` | `{ code, message, retriable }` |
| `done` | `{ finishReason }` |

回放样本以 JSONL 存储，一行一个事件：

```json
{"t":0,"type":"start","data":{"model":"glm-4.7-flash","mode":"replay"}}
{"t":312,"type":"delta","data":{"text":"{\"baseVersion\":42,"}}
{"t":980,"type":"delta","data":{"text":"\"patches\":[...]}"}}
{"t":2110,"type":"usage","data":{"inputTokens":1830,"outputTokens":620}}
{"t":2120,"type":"done","data":{"finishReason":"stop"}}
```

### 7.2 补丁契约

```json
{
  "baseVersion": 42,
  "task": "create",
  "patches": [
    {
      "op": "insert",
      "parentId": "root",
      "index": 0,
      "node": {
        "id": "auto-1",
        "type": "lc-form",
        "props": { "title": "活动报名" },
        "children": []
      },
      "reason": "需求是报名表单，作为页面主结构"
    }
  ]
}
```

| 字段 | 约束 |
|---|---|
| `baseVersion` | 必填，必须等于当前文档版本，否则整包拒收 |
| `task` | `create` / `update` / `explain` |
| `op` | 仅 `insert` / `update` / `move` / `remove` |
| `node.id` | 可省略，应用时统一由 tree 层重分配 |
| `reason` | 必填，用于 UI 展示“为什么这么改” |

`explain` 任务不产生补丁，只产出文本。

### 7.3 上下文包

| 字段 | 内容 | 预算占比 |
|---|---|---|
| `system` | 规则、可用 op、输出格式约束 | 20% |
| `contract` | 组件契约裁剪：id、标题、属性名与类型、允许的子节点 | 30% |
| `document` | 选中子树 + 兄弟节点一行摘要 | 30% |
| `dialog` | 最近两轮对话 | 20% |

硬上限：单次请求 ≤ 6000 tokens；超限时按 `dialog → document → contract` 的顺序裁剪，先丢历史，再丢兄弟摘要，最后只保留选中子树。

### 7.4 fixture 元信息

| 字段 | 说明 |
|---|---|
| `id` | 与场景对应，如 `create-form` |
| `title` | 面板上展示的场景名 |
| `model` | 录制时使用的模型 |
| `promptHash` | 提示词版本指纹 |
| `appVersion` | 页面 schema 版本 |
| `recordedAt` | 录制日期 |
| `files` | 事件文件列表（成功样本 / 失败样本） |

页面加载时比对 `promptHash` 与 `appVersion`，不一致时提示“回放可能已过期”，不静默播放。

---

## 8. 关键流程

### 8.1 生成链路（9 步）

| 步骤 | 做什么 | 失败分支 |
|---|---|---|
| 1 上下文装配 | 读取选中子树、裁剪契约、组装消息 | 选中无效 → 提示重新选择 |
| 2 发起请求 | 按模式选 provider，带 `baseVersion` | 网络失败 → 提示并保留草稿 |
| 3 增量解析 | 边收边解析 JSON 片段 | 截断 → 进入修复 |
| 4 结构校验 | op、字段、类型 | 不合法 → 修复 |
| 5 语义校验 | 组件注册、属性 schema、引用、容器规则、循环 | 不合法 → 修复 |
| 6 自动修复 | 回喂错误，最多 2 次 | 仍失败 → 降级为只读草稿 |
| 7 转成命令 | 补丁逐条映射为命令 | 单条失败 → 跳过并标记 |
| 8 差异预览 | 节点树 diff，按增删改分组 | 无变化 → 提示“模型未产生有效修改” |
| 9 接受 / 拒绝 | 接受入历史；拒绝执行逆命令 | 拒绝失败 → 回滚快照 |

### 8.2 修复重试

- 只回喂失败条目与错误码，不重发整包。
- 最多 2 次，第 2 次仍失败则展示“草稿”，可复制、不可应用。
- 修复抽屉记录每次失败原因与修正内容，供演示。

### 8.3 接受 / 拒绝 / 撤销

- 接受：命令逐条执行，历史面板出现“AI 生成”分组。
- 拒绝：不执行任何命令。
- 撤销：走现有历史栈，历史面板可定位到 AI 分组。

### 8.4 模式切换与降级

| 场景 | 行为 |
|---|---|
| 默认进入 | replay |
| 点击“实时” | 弹出口令输入 → 校验 → 换短期 token → live |
| 口令额度耗尽 / 过期 | 提示原因，自动退回 replay |
| live 请求失败 | 提示错误码，保留输入，可重试一次后降级 |
| BYOK | 选模型 → 输入 key → 连接自检 → 直连；失败给出 CORS 或权限原因 |

---

## 9. 校验规则

| 层 | 规则 | 示例 |
|---|---|---|
| 结构 | op 合法、必填字段、类型正确 | `insert` 缺少 `parentId` |
| 语义 | 组件已注册、属性在 `propsSchema` 内、引用的数据源字段存在、容器允许该子节点、无循环引用 | 模型给出不存在的 `lc-chart3d` |
| 业务 | 文档版本一致、页面节点数上限、必填节点未删除 | 删除页面根节点 |

每条错误包含：`code`、`path`（节点 id / 属性名）、`message`、`repairable`。

---

## 10. 上下文预算

| 策略 | 说明 |
|---|---|
| 只发选中子树 | 不整树发送 |
| 兄弟摘要 | 一行一个：id + type + 文本摘要 |
| 契约裁剪 | 去掉默认值、示例、样式描述，只留 id / 标题 / 属性类型 / 子节点规则 |
| 历史压缩 | 最近两轮 + 更早的摘要 |
| 超限顺序 | dialog → document（兄弟）→ contract（次要组件） |

指标：每次请求记录实际 tokens，超 6000 即视为预算失效，在指标面板标红。

---

## 11. UI 设计

### 11.1 布局

- 底部抽屉默认 96px 高，只露输入框与模式标识。
- 展开后 60% 高度：左侧消息流，右侧差异/指标。
- 抽屉高度可拖拽，记忆在本标签页内。

### 11.2 会话状态机

`idle → requesting → streaming → parsing → validating → repairing → reviewing → applied / rejected / failed`

每个状态对应固定的 UI 呈现与可用动作，不允许出现“无状态”的中间态。

### 11.3 错误分型

| 错误 | 提示 | 可用动作 |
|---|---|---|
| JSON 截断 | “输出被截断，正在修复” | 自动重试、取消 |
| 组件不存在 | “模型引用了未注册组件” | 查看详情、重新生成 |
| 属性非法 | “属性 x 不在契约内” | 忽略该条、重新生成 |
| 版本冲突 | “文档已变更” | 重新生成 |
| 网络/额度 | “请求失败/额度不足” | 重试、切换回放 |

### 11.4 不抖动规则

- 结构化卡片预留固定高度，字段逐个挂载。
- 列表滚动只在用户位于底部时跟随。
- 单帧不产生两次以上布局变更。

---

## 12. 性能预算

| 指标 | 目标 |
|---|---|
| 回放首个结构化字段出现 | ≤ 1s |
| 补丁应用 | ≤ 16ms |
| 单次上下文 | ≤ 6000 tokens |
| 消息流渲染 | 不产生长任务 > 50ms |
| 抽屉展开动画 | ≤ 200ms，使用 transform |

---

## 13. 安全与降级

- BYOK key 只存内存，不进 localStorage / sessionStorage / URL / 日志。
- 口令与 token 不写日志，不落 localStorage（标签页内内存即可）。
- 页面明确提示“key 只发往所选的模型服务商”。
- WebGPU 无关，本页不依赖图形能力；低端设备只影响动画。
- 回放完全离线，任何网络异常都不影响演示。

---

## 14. 测试计划

### 14.1 单测

| 模块 | 用例 |
|---|---|
| `events` | 未知类型拒收、字段缺失 |
| `stream` | 分片解析、截断、多对象、转义字符 |
| `patch` | op 归一化、baseVersion 不一致、空补丁 |
| `validate` | 未注册组件、属性越界、循环引用、容器规则 |
| `repair` | 一次成功、两次失败降级、不可修复类型 |
| `diff` | 新增、更新、移动、删除、混合 |
| `replay` | 同一 fixture 两次回放产出一致 |
| `budget` | 超限裁剪顺序、边界值 |

### 14.2 冒烟

- 打开页面 → 选场景 → 回放 → 接受 → 撤销 → 重做。
- 注入失败场景 → 修复成功。
- 切换 BYOK → 无 key 时给出提示。

### 14.3 fixture 录制清单

| id | 场景 | 必录 |
|---|---|---|
| `create-form` | 空画布生成报名表单 | 成功样本 |
| `edit-card` | 修改卡片标题与按钮颜色 | 成功样本 |
| `bad-json` | 截断输出 | 失败样本 + 修复后成功样本 |
| `over-budget` | 触发上下文裁剪 | 成功样本 |

---

## 15. 验收清单

- [ ] 断网可完整演示四幕。
- [ ] 每条补丁可撤销，撤销后快照与生成前一致。
- [ ] 非法 JSON 能修复，修复过程可见。
- [ ] `baseVersion` 冲突能拒收且不覆盖用户改动。
- [ ] 指标面板展示 token、耗时、重试、模型。
- [ ] 现有关闭 Copilot 的 lowCode 页行为完全不变。
- [ ] 现有编辑器单测全部通过。

---

## 16. 里程碑

| 阶段 | 范围 | 产出 |
|---|---|---|
| M1 | 事件协议 + replay + mock + 页面壳 | 固定场景可流式播放 |
| M2 | 上下文 + 补丁 + 校验 + 命令 + 撤销 | 回放可真实改动文档 |
| M3 | 差异预览 + 修复 + 指标 + 底部抽屉 | 四幕可完整演示 |
| M4 | live + 口令 + 本地代理 + BYOK | 线上可真实运行 |

---

## 17. 风险与对策

| 风险 | 影响 | 对策 |
|---|---|---|
| EditorShell 插槽改动引发回归 | 现有低代码页异常 | 只加插槽与 prop，默认关闭；跑全量编辑器单测 |
| 模型输出不稳定 | 演示翻车 | 默认回放；失败样本专录 |
| 免费档并发低 | 请求排队 | 队列 + 退避 + 自动退回放 |
| CORS 不支持 | BYOK 不可用 | 能力表标注，失败给明确原因 |
| fixture 与提示词漂移 | 回放对不上 | promptHash + 版本校验 |

---

## 18. 待定项

1. 口令实时模式是否也允许 BYOK 并存展示（建议允许，但默认收起）。
2. 指标面板是否暴露“预估费用”（建议只显示 token，不显示金额，避免汇率与调价误差）。
3. 是否需要“保存为我的场景”（建议不做，超出范围）。
