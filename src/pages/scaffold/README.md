# 在线脚手架配置台（scaffold）

一套**规则驱动**的工程结构推导工具：用户选择技术栈，页面在浏览器内存中现场合成一个完整工程，
并解释每个目录、每个文件为什么存在。演示入口：`/scaffold`（首页太阳系的「海王星」进入）。

它不是展示本仓库的目录结构，而是验证一种能力：把脚手架抽象成「选项 → 规则 → 产物」，
让结果可推导、可追溯、可自检。所有计算都在浏览器内存中完成，不写磁盘、不安装依赖。

---

## 1. 页面结构

```
预设落地页
├── 四个预设：Vue3 中后台 / React 管理后台 / Vue3 官网 / Monorepo 多包
└── 从零开始：最小配置起步

配置台（三栏）
├── 左：配置面板，20 个选项分四组（基础 / 架构 / 生态 / 工程化）
├── 中：目录树 / 说明 / 变更 三个视图
├── 右：选中节点的用途、来源选项、规则链、代码预览
└── 底：文件数、依赖数、体检状态、下载 ZIP、复制命令、分享链接
```

其他入口：

- 右上角「关于本页」：说明页面在证明什么、关键取舍与边界
- 底部「体检」：一致性自检报告，分错误 / 警告 / 提示
- 底部「全部规则」：规则注册表，展示每条规则是否启用及未启用原因

### 演示路径

1. 选一个预设进入配置台，先看目录树与右侧用途。
2. 展开「工程化」，把「单元测试」切到「不需要」。
3. 打开「变更」页，查看被影响文件的增删改与行级差异。
4. 点「体检」查看一致性报告，再点「全部规则」看未启用原因。
5. 点任意文件右侧的「规则链」，确认结果可以追溯到具体选项。
6. 点底部「下载 ZIP」，得到一个带项目根目录的压缩包（不含锁文件，解压后需要安装）。

---

## 2. 目录结构

```
src/pages/scaffold/
├── index.vue                    唯一页面入口，负责阶段切换、快照与 diff 状态
└── common/
    ├── theme.css                本页视觉变量（含 Teleport 抽屉的作用域变量）
    ├── presets.js               四个预设与最小配置
    ├── data/
    │   └── deps-catalog.js      依赖版本目录：版本、用途、快照月份
    ├── utils/
    │   ├── format.js            状态文案、路径缩写、分享链接编解码
    │   ├── zip.js               零依赖 ZIP 写入器：CRC32、STORE / DEFLATE、权限位
    │   ├── download.js          浏览器下载封装：Blob、对象 URL、释放
    │   └── __tests__/           ZIP 往返、目录条目、权限位、确定性
    ├── core/                    纯 JS，零 Vue 依赖，可独立单测
    │   ├── options.js           20 个选项、取值约束与摘要
    │   ├── context.js           选择摊平成 ctx 标志位与路径助手
    │   ├── compose.js           核心合成器：修正、执行规则、装配、溯源、自检
    │   ├── validate.js          一致性自检
    │   ├── diff.js              文件级对比 + 行级 LCS
    │   ├── tree.js              路径 → 目录树，并补全目录职责
    │   ├── index.js             对外 API
    │   ├── rules/               规则注册表，按四组拆分
    │   ├── templates/           文件内容模板，按四组拆分
    │   ├── assemblers/
    │   │   └── config.js        入口 / Vite / Webpack / package.json 装配器
    │   └── __tests__/           合成、修正、自检、diff、树、清单
    └── components/              纯展示组件
        ├── PresetLanding.vue    预设落地页
        ├── OptionPanel.vue      左侧配置
        ├── FileTree.vue         目录树容器
        ├── TreeNode.vue         递归树节点（自动展开、变更标记）
        ├── DocView.vue          按目录分组的说明视图
        ├── DiffView.vue         变更列表与行级 diff
        ├── NodeDetail.vue       右侧详情：用途 / 来源 / 规则链 / 代码
        ├── CodePreview.vue      轻量着色与行号
        ├── SummaryBar.vue       底部统计与操作
        ├── DrawerPanel.vue      通用抽屉（Teleport）
        ├── AboutPanel.vue       设计说明
        ├── RuleList.vue         规则注册表
        └── CheckList.vue        体检报告
```

依赖方向是单向的：

```
index.vue → components → core → data
```

`core` 不感知 Vue，`components` 不直接调用规则或模板，只消费 `project` 这棵结果对象。

---

## 3. 数据结构

### 3.1 选项

```js
{
  id: 'router',
  label: '路由',
  desc: '是否拆分多页面，以及路由表由谁提供',
  values: [
    { id: 'vue-router', label: 'Vue Router', only: 'vue', recommended: true },
    { id: 'react-router', label: 'React Router', only: 'react' },
    { id: 'none', label: '不需要' },
  ]
}
```

- `only`：只在某个框架下出现
- `requires`：依赖其它选项的取值，例如权限要求路由不为 none
- `recommended`：界面上的推荐标记

### 3.2 规则

```js
{
  id: 'arch/router-vue',
  label: 'Vue Router 路由',
  group: 'arch',
  optionId: 'router',
  valueId: 'vue-router',
  when: (ctx) => ctx.isVue && ctx.hasRouter,
  apply: (ctx) => ({
    nodes: [{ path, purpose, content, lang, replace? }],
    fragments: [{ target: 'entry', kind: 'import' | 'body' | 'plugin', code, order }],
    deps: ['vue-router'],
    devDeps: [],
  })
}
```

规则只声明“选中这个值产出什么”，不读全局状态，不直接写文件。

### 3.3 产物节点与溯源

```js
{
  path: 'src/router/index.ts',
  purpose: '路由表：页面组件懒加载，守卫在此注册',
  lang: 'ts',
  content: '...',
  traces: [
    { ruleId, ruleLabel, optionId, valueId, action: 'create' | 'replace' | 'merge' | 'patch', note }
  ]
}
```

`traces` 是页面的证据链：右侧「来源选项」与「规则链」都由它反推，不额外维护一份映射。

### 3.4 合成结果

```js
{
  ctx, selections, adjustments,
  nodes, tree, dirs,
  packageJson, deps, stack,
  ruleLog, checks,
  stats: { files, dirs, loc, deps, devDeps, rules },
  catalogUpdatedAt
}
```

---

## 4. 核心实现思路

### 4.1 取值修正：先保证合法，再执行规则

`resolveSelections` 做两件事，并迭代到稳定（上限 10 轮）：

1. 每个选项的当前值必须在当前框架下可用，不可用则替换为第一个可用值；
2. 每个取值的 `requires` 必须满足，缺失则自动补全被依赖选项。

例如：

- 从 Vue 切到 React：Vue Router、Pinia、Element Plus 自动替换为 React Router、Zustand、Ant Design；
- 选择路由守卫但没有路由：自动把路由补成当前框架的默认实现；
- 选择 Monorepo 但包管理器是 npm：自动切回 pnpm。

每次修正都写入 `adjustments`，并在体检报告里以 info 级别呈现，不做静默修改。

### 4.2 规则注册表：顺序即优先级

规则按 `基础 → 架构 → 生态 → 工程化` 执行（`rules/index.js`）。
同名文件后执行的规则覆盖先执行的规则，覆盖会记一条 `replace` 溯源。

显式声明 `replace: true` 的场景：

- 路由规则把根组件换成带 `RouterView` / `Outlet` 的布局；
- 权限规则把路由表换成注册了守卫的版本；
- Monorepo 把应用工具文件换成从内部包转发的版本。

未声明但内容不同的情况也会覆盖，并如实记为“规则顺序靠后”，避免溯源缺失。

### 4.3 片段装配：共享文件不能被某个选项独占

入口、`vite.config`、`webpack.config`、`package.json` 会被多个选项同时修改，因此采用片段累积：

- 路由规则贡献 `import router` 与 `app.use(router)`
- 状态规则贡献 `import pinia` 与 `app.use(pinia)`
- UI 规则贡献组件库引入与注册
- 样式规则贡献全局样式引入

`assemblers/config.js` 按 `order` 合并片段，再套上框架骨架：

- Vue 入口：`createApp(App)` → 片段 body → `app.mount('#app')`
- React 入口：有路由时渲染 `RouterProvider`，无路由时渲染 `App`
- Vite 配置：框架插件 + 片段插件 + 别名 + 开发代理
- Webpack 配置：loader 规则按框架 / 语言 / 样式动态生成
- `package.json`：依赖来自规则汇总，脚本按选择推导（lint / test / e2e / prepare）

### 4.4 目录树：每个目录都要有说明

`tree.js` 把扁平路径还原成树，并按“精确路径 → 目录名 → 兜底文案”三级补全目录职责，
例如 `src/router` 是“路由表与守卫”，`tests/unit` 是“工具函数与组件的单元测试”。
排序上目录优先，源码目录在隐藏目录之前，清单与入口文件在配置文件之前。

### 4.5 一致性自检：生成器要能发现自己错了

`validate.js` 在合成后检查：

1. **依赖闭合**：每个裸模块引用都必须在 `dependencies` / `devDependencies` 中
2. **引用闭合**：每个相对 import 都必须能在生成结果里解析到文件或 `index`
3. **入口装配**：选了路由 / Pinia / 样式，入口必须有对应注册
4. **脚本完整**：`dev` 与 `build` 必须存在
5. **结构矛盾**：无路由却生成 `views/pages`、Monorepo 未使用 pnpm 等
6. **版本目录**：依赖必须能在 `deps-catalog.js` 找到
7. **自动调整**：把 `adjustments` 转为 info，保证修正是可见的

报告分 `error / warn / info` 三级，节点可跳转，路径可点击定位。

### 4.6 变更对比：切换选项后看差异，而不是整树闪烁

每次切换保存上一版 `project` 快照：

- `diffProjects(prev, next)` 计算新增 / 删除 / 修改
- 修改文件用 LCS 做行级 diff，按 3 行上下文合并 hunk
- 目录树节点显示 A / M / D 徽标
- 「变更」页展示文件级摘要与逐行内容

没有上一版时全部视为新增，用于首次进入；进入预设时把快照重置为当前结果，避免一进来就满屏变更。

### 4.7 页面状态：单一入口

`index.vue` 中所有配置变化都走 `applySelections`：

```
resolveSelections → composeProject → 记录上一版 → 写入新结果 → diffProjects → 修正选中项 → 同步 URL
```

页面只有 `landing / studio` 两个阶段；预设切换会重置快照，手动改选项会保留快照用于 diff。
配置以 `?c=option:value,...&preset=id` 写入地址栏，分享链接可直接还原。

### 4.8 零新增依赖

为了证明“不靠堆库也能做”，以下能力全部自实现：

- 代码着色：按行正则切分字符串、注释、关键字、数字
- 行级 diff：LCS + hunk 合并
- 目录树：递归组件 + 搜索结果剪枝
- 抽屉：`Teleport` + `Transition`
- ZIP 打包：CRC32 + 本地文件头 + 中央目录 + EOCD，压缩用原生 `CompressionStream`
- 数字统计、路径缩写、URL 编解码：普通工具函数

### 4.9 压缩包下载

底部「下载 ZIP」把当前 `project.nodes` 打包成一个带项目根目录的压缩包：

- **条目来源**：直接取目录树里的文件，保证“看到的就是下载到的”
- **根目录**：`my-app/` 或 `my-workspace/`，解压不会污染当前目录
- **目录条目**：空目录显式写入 `path/`，否则解压后不会出现
- **压缩策略**：优先 `CompressionStream('deflate-raw')`，不可用时回退 STORE；
  每个文件比较压缩前后大小，压不小就存原样
- **权限位**：`.husky/pre-commit`、`.husky/commit-msg` 写入 0755，其余 0644
- **确定性**：条目按路径排序，时间戳可注入，同一配置可复现同一字节流

`zip.js` 是纯函数模块，不依赖 DOM；`download.js` 只负责 Blob、对象 URL 与触发下载。
打包模块通过动态 `import()` 加载，不进入首屏 chunk。

需要注意：压缩包**不含锁文件**。`pnpm-lock.yaml` 这类文件需要在真实 registry 上解析依赖，
纯前端无法可靠生成，因此解压后仍需执行一次安装。

---

## 5. 关键约定

### 新增一个选项

1. 在 `core/options.js` 增加选项与取值（含 `only` / `requires` / `recommended`）
2. 在对应 `rules/*.js` 增加规则，声明 `when` 与 `apply`
3. 如需新文件，在 `templates/*.js` 增加模板函数，规则里通过 `ctx.p()` / `ctx.s()` 拼路径
4. 如需修改共享文件，贡献 `fragments`，不要整文件覆盖
5. 在 `core/__tests__` 补用例，并跑 `npm run verify:scaffold`

### 维护依赖版本

只改 `data/deps-catalog.js`。规则里不出现版本字符串；页面与 README 中的版本都来自这份目录，
`CATALOG_UPDATED_AT` 用于提示快照月份。

### 规则与模板的边界

- 规则决定“有什么、放哪里、为什么”
- 模板决定“长什么样”
- 装配器决定“多个规则如何合成同一个文件”

三者不要互相越界，否则组合爆炸会重新出现。

---

## 6. 验证方式

```bash
npm test                                        # 全量单测，含 41 个脚手架用例
npm run verify:scaffold                         # 四个预设的结构 / 依赖 / 引用校验
npm run verify:scaffold -- --zip                # 额外校验 ZIP 能逐文件解回
npm run verify:scaffold -- --build=vue-admin --pm=npm   # 真实安装与构建抽检
```

单测覆盖：

- 四个预设无 error 级问题、脚本完整
- Vue 不出现 React 专属文件，React 不出现 `.vue`
- Monorepo 目录前缀、workspace 依赖
- 溯源链、片段装配、规则日志
- 取值修正（框架切换、权限依赖路由、Monorepo 依赖 pnpm）
- 依赖闭合、引用缺失、脚本缺失、版本目录缺失
- 行级 diff、hunk 上下文、文件级增删改
- 目录职责与树排序
- ZIP：CRC32、STORE / DEFLATE 往返、目录条目、权限位、确定性

`verify-scaffold.mjs` 与页面共用同一套生成器，不存在第二套实现；构建抽检会把结果写入系统临时目录，
不会污染仓库。`--zip` 会用 Node 的 `zlib.inflateRawSync` 把压缩包解回，逐文件比对内容与 CRC。

---

## 7. 边界与后续

**当前覆盖**

- SPA 主线：Vue 3 / React 18、TypeScript / JavaScript、Vite / Webpack 5
- 20 个选项、4 个预设，约 20–45 个文件、16–33 个依赖
- 规则库对齐 `create-vue` 与 `create-vite` 的目录与配置约定

**暂不覆盖**

- SSR / SSG（Nuxt、Next）会引入整套框架分支，规则量指数增长
- 微前端、组件库模式、PWA、Mock、体积分析、Rspack 作为二期候选
- 真实落盘与真实安装：页面只做演示，但支持导出 ZIP；解压后需要自行安装，构建抽检由独立脚本完成

**刻意保留的诚实**

- 依赖版本是快照，不冒充实时最新
- 自动修正会显示在体检里，不静默处理
- 只说“已通过生成器自检”，不宣称“已被 CI 验证”

---

## 8. 与 lowCode 页的分工

| | lowCode | scaffold |
| --- | --- | --- |
| 解决的问题 | 页面怎么在运行时跑起来 | 工程怎么在构建前长出来 |
| 核心 | 文档树、节点级订阅、表达式沙箱、编辑器历史 | 选项建模、规则合成、配置装配、依赖推导 |
| 产物 | 可运行 HTML / Vue SFC | 目录结构、配置文件、package.json |
| 共同点 | 都是声明式驱动、可溯源、可验证 | 同左 |
