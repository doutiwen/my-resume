// 选项定义：四组共 20 项
// 每个选项是单选，值上可以声明：
//   only       只适用于某个框架（vue / react），不匹配的值不会出现在界面上
//   requires   依赖其它选项的取值，缺失时合成阶段会自动补全并记录调整
//   recommended 界面上的推荐标记
// 所有选项、值的文案都集中在这里，规则模块只引用 id，避免文案散落。

export const OPTION_GROUPS = [
  {
    id: 'base',
    label: '基础',
    hint: '框架、语言、构建与包管理，决定项目的底座',
    options: [
      {
        id: 'framework',
        label: '框架',
        desc: '决定组件模型、生态与部分目录约定',
        values: [
          {
            id: 'vue',
            label: 'Vue 3',
            desc: '组合式 API + 单文件组件，生态完整，适合中后台与官网',
            recommended: true,
          },
          {
            id: 'react',
            label: 'React 18',
            desc: '函数组件 + Hooks，生态庞大，适合复杂交互与跨端复用',
          },
        ],
      },
      {
        id: 'language',
        label: '语言',
        desc: '影响文件扩展名、类型配置与构建脚本',
        values: [
          {
            id: 'ts',
            label: 'TypeScript',
            desc: '类型约束、编辑器提示与重构安全，中大型项目首选',
            recommended: true,
          },
          {
            id: 'js',
            label: 'JavaScript',
            desc: '零类型成本，适合小体积页面或快速验证',
          },
        ],
      },
      {
        id: 'bundler',
        label: '构建工具',
        desc: '影响配置文件、脚本与插件体系',
        values: [
          {
            id: 'vite',
            label: 'Vite',
            desc: '基于 ESM 的开发服务器，启动快、配置少，当前主流',
            recommended: true,
          },
          {
            id: 'webpack',
            label: 'Webpack 5',
            desc: '成熟稳定、插件生态庞大，适合历史项目与深度定制',
          },
        ],
      },
      {
        id: 'packageManager',
        label: '包管理器',
        desc: '影响安装命令、锁文件与 Monorepo 能力',
        values: [
          {
            id: 'pnpm',
            label: 'pnpm',
            desc: '硬链接节省磁盘、依赖严格，Monorepo 场景首选',
            recommended: true,
          },
          { id: 'npm', label: 'npm', desc: 'Node 自带，零额外安装成本' },
          { id: 'yarn', label: 'Yarn', desc: '经典选择，团队已有约定时可沿用' },
        ],
      },
    ],
  },
  {
    id: 'arch',
    label: '架构',
    hint: '路由、状态、请求与权限，决定页面之间如何协作',
    options: [
      {
        id: 'router',
        label: '路由',
        desc: '是否拆分多页面，以及路由表由谁提供',
        values: [
          {
            id: 'vue-router',
            label: 'Vue Router',
            desc: '官方路由，支持懒加载、守卫与嵌套路由',
            only: 'vue',
            recommended: true,
          },
          {
            id: 'react-router',
            label: 'React Router',
            desc: 'createBrowserRouter 数据路由，支持 loader 与嵌套',
            only: 'react',
            recommended: true,
          },
          { id: 'none', label: '不需要', desc: '单页应用，只有一个入口组件' },
        ],
      },
      {
        id: 'state',
        label: '状态管理',
        desc: '跨组件共享状态的方案',
        values: [
          {
            id: 'pinia',
            label: 'Pinia',
            desc: 'Vue 官方状态管理，模块化 store，类型推导友好',
            only: 'vue',
            recommended: true,
          },
          {
            id: 'zustand',
            label: 'Zustand',
            desc: '极简 React 状态管理，无 Provider 嵌套',
            only: 'react',
            recommended: true,
          },
          { id: 'none', label: '不需要', desc: '状态只在组件内部，用 props 与 context 即可' },
        ],
      },
      {
        id: 'request',
        label: '请求封装',
        desc: '统一的 HTTP 层，负责超时、错误与鉴权头',
        values: [
          {
            id: 'axios',
            label: 'Axios 封装',
            desc: '拦截器与取消能力完善，中后台常见选择',
            recommended: true,
          },
          { id: 'fetch', label: 'Fetch 封装', desc: '零依赖，用 AbortController 实现超时' },
          { id: 'none', label: '不需要', desc: '项目暂不发起请求' },
        ],
      },
      {
        id: 'auth',
        label: '权限',
        desc: '登录态校验与路由访问控制',
        values: [
          {
            id: 'guard',
            label: '路由守卫',
            desc: '未登录跳转登录页，登录后回跳原地址',
            requires: { router: ['vue-router', 'react-router'] },
            recommended: true,
          },
          { id: 'none', label: '不需要', desc: '没有登录与权限要求' },
        ],
      },
    ],
  },
  {
    id: 'eco',
    label: '生态',
    hint: 'UI、样式、国际化与可视化，决定页面长什么样',
    options: [
      {
        id: 'ui',
        label: 'UI 组件库',
        desc: '组件库会带来样式与按需引入方案',
        values: [
          {
            id: 'element-plus',
            label: 'Element Plus',
            desc: 'Vue 中后台事实标准，组件覆盖广',
            only: 'vue',
            recommended: true,
          },
          {
            id: 'naive',
            label: 'Naive UI',
            desc: 'Vue 3 原生实现，TypeScript 类型完整',
            only: 'vue',
          },
          {
            id: 'antd',
            label: 'Ant Design',
            desc: 'React 中后台主流选择，设计语言成熟',
            only: 'react',
            recommended: true,
          },
          { id: 'none', label: '不需要', desc: '自己写组件，避免样式被组件库绑定' },
        ],
      },
      {
        id: 'style',
        label: '样式方案',
        desc: '影响全局样式入口、预处理器与配套配置',
        values: [
          {
            id: 'scss',
            label: 'SCSS + CSS Modules',
            desc: '变量与嵌套表达力强，适合中大型项目',
            recommended: true,
          },
          { id: 'tailwind', label: 'Tailwind CSS', desc: '原子类直接在模板里组合，适合快速迭代' },
          { id: 'css', label: '原生 CSS', desc: '零依赖，配合 CSS 变量做主题' },
        ],
      },
      {
        id: 'i18n',
        label: '国际化',
        desc: '按框架自动选择 vue-i18n 或 react-i18next',
        values: [
          {
            id: 'i18n',
            label: '启用',
            desc: '生成语言包与初始化代码，支持中英文切换',
          },
          { id: 'none', label: '不需要', desc: '只面向单一语言' },
        ],
      },
      {
        id: 'visual',
        label: '数据可视化',
        desc: '图表能力与容器组件',
        values: [
          {
            id: 'echarts',
            label: 'ECharts',
            desc: '生成带 resize 与销毁逻辑的图表容器组件',
          },
          { id: 'none', label: '不需要', desc: '没有图表需求' },
        ],
      },
    ],
  },
  {
    id: 'eng',
    label: '工程化',
    hint: '规范、测试、提交、CI 与交付，决定项目能不能长期维护',
    options: [
      {
        id: 'lint',
        label: '代码规范',
        desc: '统一风格并拦截明显错误',
        values: [
          {
            id: 'eslint',
            label: 'ESLint + Prettier',
            desc: 'Flat Config，按框架启用对应插件',
            recommended: true,
          },
          { id: 'none', label: '不需要', desc: '不引入规范检查' },
        ],
      },
      {
        id: 'test',
        label: '单元测试',
        desc: '组件与工具函数的测试框架',
        values: [
          {
            id: 'vitest',
            label: 'Vitest',
            desc: '与 Vite 共用配置，启动快，推荐',
            recommended: true,
          },
          { id: 'jest', label: 'Jest', desc: '生态成熟，Webpack 项目里更常见' },
          { id: 'none', label: '不需要', desc: '不写单元测试' },
        ],
      },
      {
        id: 'e2e',
        label: '端到端测试',
        desc: '在真实浏览器里验证关键流程',
        values: [
          {
            id: 'playwright',
            label: 'Playwright',
            desc: '多浏览器、自动等待，适合回归测试',
          },
          { id: 'none', label: '不需要', desc: '暂不做端到端测试' },
        ],
      },
      {
        id: 'commit',
        label: '提交规范',
        desc: '提交前自动检查，提交信息统一格式',
        values: [
          {
            id: 'husky',
            label: 'husky + lint-staged',
            desc: '只检查暂存区文件，并用 commitlint 约束提交信息',
          },
          { id: 'none', label: '不需要', desc: '不启用 Git 钩子' },
        ],
      },
      {
        id: 'ci',
        label: '持续集成',
        desc: '推送后自动安装、检查、测试与构建',
        values: [
          { id: 'github', label: 'GitHub Actions', desc: '生成完整的 CI 工作流文件' },
          { id: 'none', label: '不需要', desc: '不生成流水线配置' },
        ],
      },
      {
        id: 'container',
        label: '容器交付',
        desc: '多阶段构建镜像，用 nginx 托管静态产物',
        values: [
          {
            id: 'docker',
            label: 'Docker + nginx',
            desc: '生成 Dockerfile、nginx 配置与 .dockerignore',
          },
          { id: 'none', label: '不需要', desc: '直接部署静态文件' },
        ],
      },
      {
        id: 'env',
        label: '环境变量',
        desc: '区分开发、生产环境的配置',
        values: [
          {
            id: 'env',
            label: '多环境 .env',
            desc: '生成 .env / .env.development / .env.production',
          },
          { id: 'none', label: '不需要', desc: '没有环境差异' },
        ],
      },
      {
        id: 'monorepo',
        label: '仓库形态',
        desc: '单包仓库，或用 pnpm workspace 拆分多包',
        values: [
          {
            id: 'workspace',
            label: 'pnpm workspace',
            desc: '应用放 apps/web，公共代码拆到 packages/*',
            requires: { packageManager: ['pnpm'] },
          },
          { id: 'none', label: '单包仓库', desc: '一个 package.json 管理全部代码' },
        ],
      },
    ],
  },
];

// 拍平后的选项列表，规则与界面都基于它查找
export const OPTIONS = OPTION_GROUPS.flatMap((group) =>
  group.options.map((option) => ({ ...option, groupId: group.id, groupLabel: group.label })),
);

// 默认配置：Vue3 中后台的骨架，作为“从零开始”的起点
export const DEFAULT_SELECTIONS = {
  framework: 'vue',
  language: 'ts',
  bundler: 'vite',
  packageManager: 'pnpm',
  router: 'vue-router',
  state: 'pinia',
  request: 'axios',
  auth: 'none',
  ui: 'element-plus',
  style: 'scss',
  i18n: 'none',
  visual: 'none',
  lint: 'eslint',
  test: 'vitest',
  e2e: 'none',
  commit: 'none',
  ci: 'none',
  container: 'none',
  env: 'none',
  monorepo: 'none',
};

// 按 id 取选项定义
export function getOption(optionId) {
  return OPTIONS.find((option) => option.id === optionId) || null;
}

// 按选项与取值 id 取值的定义
export function getOptionValue(optionId, valueId) {
  const option = getOption(optionId);
  if (!option) return null;
  return option.values.find((value) => value.id === valueId) || null;
}

// 某个值在当前框架下是否可用
export function isValueAvailable(value, framework) {
  return !value.only || value.only === framework;
}

// 取某个选项在当前框架下可用的值，界面与合成共用这一份判断
export function getAvailableValues(optionId, framework) {
  const option = getOption(optionId);
  if (!option) return [];
  return option.values.filter((value) => isValueAvailable(value, framework));
}

// 生成技术栈摘要，用于 landing 卡片与底部统计
export function describeSelections(selections) {
  return OPTIONS.filter((option) => {
    const value = selections[option.id];
    return value && value !== 'none';
  }).map((option) => {
    const value = getOptionValue(option.id, selections[option.id]);
    return { optionId: option.id, optionLabel: option.label, value: selections[option.id], label: value ? value.label : selections[option.id] };
  });
}
