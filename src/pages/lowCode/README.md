# 低代码工作台（lowCode）

一个可直接运行的低代码编辑器：拖拽搭页、数据驱动渲染、事件编排，并能把画布导出成零依赖的可运行页面。
代码全部为原生 JavaScript + Vue 3，不依赖任何低代码框架。

## 一、实现思路

1. **文档即唯一数据源**：整个页面是一棵 JSON 文档树，节点的 `props / style / events / data` 四个分区互不侵入。
   编辑器、预览、导出都消费同一份文档，不存在"编辑器状态"和"运行时状态"两套逻辑。
2. **节点级订阅**：`DocumentStore` 按节点 id 精准通知，改一个属性只让一个 `RenderNode` 重新渲染，
   性能面板的"最近更新 N 个节点"就是这条链路的结果。
3. **命令式历史**：所有改动都包装成带 `undo/redo` 的命令（`commands.js`），连续输入按 `mergeKey` 合并，
   历史面板可跳回任意一步。
4. **注册表驱动**：组件、属性控件都通过注册表接入，内核只认 `manifest`，不关心组件来自本地还是远端。
5. **导出零依赖**：导出时把文档、运行时、表达式解析器全部内联进一个 HTML 文件，双击即开，不依赖 CDN。

## 二、目录结构与职责

```
src/pages/lowCode/
├── index.vue                 # 入口：加载组件库、首页/编辑器调度
├── Landing.vue               # 门面页：四张能力卡片，两个带「试一下」
├── core/                     # 内核（与 Vue 组件解耦，可被编辑器/预览/导出复用）
│   ├── document.js           # DocumentStore：文档仓库、提交、按节点订阅、版本号
│   ├── tree.js               # 树操作：查找/插入/删除/移动/克隆（含 id 重分配）
│   ├── Renderer.js           # 渲染入口，遍历根节点
│   ├── RenderNode.js         # 渲染单元：单节点订阅、数据源加载、容器插槽、循环展开
│   ├── local-scope.js        # 循环局部作用域：item/index 的合并、上下文包装与稳定 key
│   ├── loader.js             # 组件异步加载（缓存 + 超时 + markRaw）
│   ├── registry.js           # 组件注册表与属性控件注册表
│   ├── manifest.js           # 组件描述定义与契约版本校验
│   ├── validate.js           # 文档校验、节点/整树归一化
│   ├── expression.js         # 安全表达式：取值/比较/逻辑/算术/白名单函数 + 模板插值
│   ├── analyzer/             # 静态分析：{{ }} 抽取、节点语义收集、数据流图、Lint 规则与一键修复
│   ├── action.js             # 动作派发：setProps/setState/navigate/emit/request
│   ├── bus.js                # 事件总线（通道消息）
│   ├── channel.js            # 通道命名：page:<name> / container:<id>:<name>
│   ├── context.js            # 运行时上下文：表达式、状态、数据源、请求、日志
│   ├── data-resolver.js      # 数据源解析（HTTP 请求 + 错误态）
│   ├── style.js              # 样式对象 → CSS（含自由定位）
│   ├── constants.js          # 分组/分区/控件/动作/数据源/模式等枚举
│   ├── event-log.js          # 事件日志
│   └── perf.js               # 渲染性能统计
├── editor/                   # 编辑器（只依赖 core 暴露的接口）
│   ├── EditorShell.vue       # 装配：工具栏、画布、属性面板、抽屉、快捷键
│   ├── Canvas.vue            # 画布：拖拽移动、吸附、缩放、多选、框选、右键菜单
│   ├── Palette.vue           # 组件库面板
│   ├── Inspector.vue         # 属性面板（按 manifest 的 propsSchema 生成）
│   ├── LayerPanel.vue        # 图层树
│   ├── Toolbar.vue           # 顶部工具栏
│   ├── commands.js           # 命令集合（新增/删除/移动/改属性/粘贴/换文档…）
│   ├── history.js            # 撤销重做 + 按步跳转
│   ├── selection.js          # 选择集（多选、主选中项）
│   ├── clipboard.js          # 复制/剪切/粘贴（自动重分配 id）
│   ├── dnd.js / dnd-state.js # 拖拽落点计算与拖拽状态
│   ├── codegen.js            # 导出：可运行 HTML / Vue SFC
│   ├── export.js             # 导出 schema 并附带校验结果
│   ├── persistence.js        # localStorage 持久化
│   ├── demo-script.js        # 一键演示（六步脚本）
│   ├── JsonDrawer.vue        # 文档 JSON 查看/导入
│   ├── HistoryPanel.vue      # 操作历史面板
│   ├── PerfPanel.vue         # 渲染性能面板
│   ├── LintPanel.vue         # DSL 诊断面板：规则命中、节点定位、一键修复
│   ├── FlowPanel.vue         # 数据流面板：上下游、影响面与画布高亮
│   ├── EventLogPanel.vue     # 事件日志面板
│   ├── Tour.vue              # 四步新手引导
│   └── controls/             # 属性控件：动作编辑器、事件列表、数据源
├── widgets/                  # 组件实现
│   ├── index.js              # 内置组件 provider（与远端组件同一协议）
│   ├── builtin/              # LcPage / LcBox / LcIf / LcText / LcButton / LcDataView 等
│   └── planned/              # 待开发组件提示词（只有 txt，无实现代码）
├── demo/                     # 示例文档与空白页模板
└── core/__tests__、editor/__tests__  # 单元回归
```

## 三、数据结构

节点：

```js
{
  id, type, version,
  props,   // 内容，由组件 manifest 的 propsSchema 描述
  style,   // 样式（可含 positionMode: 'free' 与 x/y 做自由定位）
  events,  // [{ on: 'click' | 'message:<通道>', actions: [...] }]
  data,    // { kind: 'static' | 'expr' | 'http', ... } 数据源绑定
  repeat,  // { list, itemName, indexName, keyField }，list 是表达式，用于节点级循环
  meta,    // { name, locked, hidden }，仅编辑期使用，导出时剔除
  slots,   // { default: [子节点] }，仅容器组件拥有
  state    // 仅根节点：页面初始状态
}
```

动作是纯数据，可被历史、导出、演示脚本复用：
`setProps`、`setState`、`navigate`、`emit`、`request`。

## 四、核心机制

### 1. 渲染与更新粒度
`DocumentStore.commit(mutator)` 就地修改文档并返回受影响 id，随后只通知订阅了这些 id 的 `RenderNode`。
每个节点独立订阅、独立加载组件，父级只传 `nodeId`，因此"改一个属性只更新一个节点"是结构保证，而非框架的副作用。

### 2. 安全表达式
自研递归下降解析器，支持 `+ - * / %`、比较、逻辑、`??`、属性/下标取值、括号与白名单函数
（`len / upper / lower / number / string / round / floor / ceil / abs / min / max / join`）。
拒绝 `window / document / constructor / __proto__` 等标识符，拒绝非白名单函数调用，长度上限 500，解析失败按降级处理。

### 3. 循环与条件渲染
- **节点级循环**：节点上声明 `repeat: { list, itemName, indexName, keyField }`，`list` 是表达式（如 `data`、`sources.rows`）。
  预览态按数组逐份渲染，编辑态只渲染一份并标注真实份数，避免一份配置被拖成几十个节点。
- **局部作用域**：`item / index` 通过包装运行时上下文下发，模板插值、条件求值、动作参数共用同一条作用域链；
  组件完全不需要感知变量来自循环，`{{ row.name }}` 在属性、事件和条件里写法一致。
- **条件容器**：`LcIf` 的 `when` 是裸表达式（不带 `{{ }}`），条件不成立时整块不渲染（子节点也不会创建）；
  编辑态始终展开并显示条件，保证子节点可选中。
- **静态分析同源**：循环变量会在分析阶段进入作用域栈，子节点里的 `item` 不会被误报成未定义；
  `data` 视为节点局部变量，不会污染全局数据流图。

### 4. 事件与消息
`dispatchAction` 把动作翻译成文档变更、状态写入或消息；消息支持两种作用域：

- `page:<name>`：全页广播（裸名等价于 page）
- `container:<节点id>:<name>`：只在指定子树内响应

消息可携带值，动作参数里用 `{{ event.value }}` 读取；嵌套深度上限 8，避免互相触发成环。

### 5. DSL 诊断与数据流
- **同一张引用图**：`analyzer/graph.js` 把节点与 `state / sources / event / 通道 / 裸变量` 拼成有向图，
  读边指向节点、写边来自节点，`byRef` 按引用聚合生产方与消费方，诊断与面板都复用这份结果。
- **组件可声明内部通道**：manifest 里的 `analysis.channels` 告诉分析器"这个属性是组件自己订阅的通道"，
  实时折线这类组件因此不会被误判成死通道。
- **诊断规则**：表达式语法、悬空 `target`、未定义状态、不存在的数据源、数据源重名、
  死通道 / 孤儿通道、未知变量；每条问题都带文档路径，点击可定位到画布节点。
- **一键修复**：只处理结果确定的项——移除失效动作、补齐状态初始值、把坏模板降级为纯文本；
  修复结果整份替换文档，因此可以用「撤销」回退。
- **数据流面板**：左侧列组件与数据引用，右侧展示"数据来自 / 数据流向 / 受影响组件"，
  并能在画布中一次性选中整条影响链，适合排查"改了这里会牵连谁"。

### 6. 编辑能力
- 拖拽：画布内移动、组件库拖入、插入位置提示
- 自由定位：拖动 + 边缘/中心吸附 6px + 对齐辅助线
- 选择：单选、Ctrl 多选、空白区框选（父级命中即止）
- 剪贴板：Ctrl+C / X / V，粘贴自动重分配 id，整批一条历史
- 右键菜单：复制/剪切/粘贴/删除/锁定/隐藏/上移/下移，按节点状态禁用
- 缩放：50% ~ 160%

### 7. 历史
命令式撤销栈：`undo / redo`，连续输入 600ms 内按 `mergeKey` 合并，上限 60 条；
`jumpTo(index)` 支持一步跳到任意历史位置，未执行的操作保留为可重做。

### 8. 数据源
三种绑定：静态值、表达式、HTTP 请求。解析结果同时写入节点与 `sources`，
其他节点可用 `{{ sources.xxx }}` 引用；HTTP 有加载/成功/失败三态，失败只影响当前节点。

### 9. 导出
- **可运行 HTML**：内联文档、运行时、样式与表达式解析器，隐藏节点被剔除，数据源绑定转为运行时加载；
  循环与条件在导出页里同样是运行时求值，行为与编辑器一致
- **Vue 单文件组件**：静态模板 + 内联样式，可直接放进 Vue 项目；循环按导出时数据固化成 `v-for` 常量，
  条件按导出时求值保留或省略（静态导出无法跟随运行时数据）
- **schema JSON**：导出前跑一遍文档校验，附带问题数量提示
- **预览页**：`/lowcodePreview` 读取本地已保存文档独立运行

### 10. 持久化与入口
- `lc-document-v1`：自动保存画布（300ms 防抖），加载时先校验，坏数据回落到示例页
- `lc-visited`：访问过编辑器后，下次直接进编辑器
- `lc-tour-done`：新手引导只出现一次

## 五、亮点

1. **更新粒度可验证**：工具栏与性能面板直接展示"最近更新几个节点""单次耗时""渲染 Top5"，
   不是口号，而是可当场演示的指标。
2. **表达式自研且可移植**：编辑器与导出页内联同一份解析器（`?raw` 引入），不存在"编辑能跑、导出不跑"的偏差。
3. **动作即数据**：交互不写死在组件里，换成动作列表后，历史、导出、演示脚本都能复用同一套描述。
4. **作用域消息**：容器级消息让组件之间可以解耦通信，又不会污染整页。
5. **零依赖导出**：导出的 HTML 不引任何外部脚本，适合直接交付或做离线演示。
6. **编辑体验完整**：框选、右键菜单、剪贴板、历史跳转、图层锁定/隐藏，日常编辑所需操作齐备。
7. **可扩展的组件协议**：组件通过 manifest 描述属性、默认值、分组、容器插槽与契约版本，
   远端组件与内置组件走同一套 provider 协议。
8. **首次使用有引导**：门面页 → 意图演示（单节点更新 / 零依赖导出）→ 四步引导 → 六步脚本演示，层层递进。
9. **循环与条件是一等公民**：写在节点上的 `repeat` 与 `LcIf` 条件容器，让"一份配置渲染 N 份"成为文档结构的一部分，
   而不是靠组件内部再实现一套循环；同一份作用域规则贯穿渲染、动作与静态分析。
10. **把"改坏引用"变成可诊断的问题**：诊断不只校验 JSON 结构，而是读引用图找出死通道、悬空动作、
    未定义状态，并提供可撤销的一键修复；数据流面板再把影响面直接点亮到画布上。

## 六、扩展方式

**新增组件**：按 `widgets/planned/_GUIDE.txt` 的步骤，创建 `widgets/builtin/<type>/manifest.js` 与 `index.vue`，
在 `widgets/index.js` 登记，补一条渲染回归测试。

**新增动作类型**：在 `core/constants.js` 的 `OP` 中加枚举，在 `core/action.js` 的 `dispatchAction` 中实现，
再补 `ActionEditor` 的表单项与导出运行时（`editor/codegen.js`）中的对应分支。

**新增属性控件**：实现组件后在 `editor/controls/index.js` 注册 key，
manifest 的 `propsSchema` 里用 `CONTROL` 常量引用即可。

## 七、已知边界

明确不做：节点缩放手柄、成组/解组、多插槽落点、数据源 headers 与字段映射、多页面、后端存储、
协同编辑、国际化、暗色主题、移动端适配、schema 版本迁移、图表/地图/3D 等重型组件（见 `widgets/planned`）。

## 八、本地验证

```bash
npm run dev    # 本地开发
npm test       # 单元回归（内核表达式、校验、静态分析、诊断修复、命令、导出、通信、剪贴板、历史、性能）
npm run build  # 生产构建
```
