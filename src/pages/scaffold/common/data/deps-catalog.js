// 依赖版本目录
// 页面里所有 package.json 的版本号都取自这里，避免在规则里散落版本字符串。
// 版本尽量对齐当前仓库实际依赖；快照日期用于向使用者说明“这不是实时最新版本”。
export const CATALOG_UPDATED_AT = '2026-12';

// kind: dep 表示运行时依赖，dev 表示开发依赖
// purpose: 右侧详情里展示的用途说明
export const DEPS_CATALOG = {
  // ===== 运行时依赖 =====
  vue: { version: '^3.5.13', kind: 'dep', purpose: 'Vue 3 运行时，负责组件与响应式系统' },
  'vue-router': { version: '^4.0.12', kind: 'dep', purpose: 'Vue 官方路由，负责页面切换与守卫' },
  pinia: { version: '^3.0.4', kind: 'dep', purpose: 'Vue 官方状态管理，按模块拆分 store' },
  'element-plus': { version: '^2.1.10', kind: 'dep', purpose: 'Vue 中后台组件库' },
  'naive-ui': { version: '^2.40.1', kind: 'dep', purpose: 'Vue 3 组件库，TypeScript 友好' },
  'vue-i18n': { version: '^9.14.0', kind: 'dep', purpose: 'Vue 国际化方案' },
  react: { version: '^18.3.1', kind: 'dep', purpose: 'React 运行时' },
  'react-dom': { version: '^18.3.1', kind: 'dep', purpose: 'React DOM 渲染器' },
  'react-router-dom': { version: '^6.28.0', kind: 'dep', purpose: 'React 路由，提供 createBrowserRouter' },
  zustand: { version: '^5.0.2', kind: 'dep', purpose: '轻量 React 状态管理' },
  antd: { version: '^5.22.0', kind: 'dep', purpose: 'React 中后台组件库' },
  i18next: { version: '^23.16.0', kind: 'dep', purpose: '国际化核心库' },
  'react-i18next': { version: '^15.1.0', kind: 'dep', purpose: 'React 的 i18next 绑定' },
  axios: { version: '^1.7.9', kind: 'dep', purpose: 'HTTP 请求库，支持拦截器' },
  echarts: { version: '^6.0.0', kind: 'dep', purpose: '图表库，按需实例化并自动 resize' },
  '@my/utils': { version: 'workspace:*', kind: 'dep', purpose: 'Monorepo 内部工具包，通过 workspace 协议链接' },
  '@my/ui': { version: 'workspace:*', kind: 'dep', purpose: 'Monorepo 内部 UI 基础包，导出设计变量' },

  // ===== 构建与语言 =====
  vite: { version: '^7.3.7', kind: 'dev', purpose: '开发服务器与生产构建' },
  '@vitejs/plugin-vue': { version: '^6.0.3', kind: 'dev', purpose: 'Vite 的 Vue 单文件组件支持' },
  '@vitejs/plugin-react': { version: '^4.3.4', kind: 'dev', purpose: 'Vite 的 React 热更新与 JSX 支持' },
  typescript: { version: '^5.7.2', kind: 'dev', purpose: 'TypeScript 编译器' },
  'vue-tsc': { version: '^2.1.10', kind: 'dev', purpose: 'Vue 单文件组件的类型检查' },
  '@types/react': { version: '^18.3.12', kind: 'dev', purpose: 'React 类型声明' },
  '@types/react-dom': { version: '^18.3.1', kind: 'dev', purpose: 'React DOM 类型声明' },
  webpack: { version: '^5.97.1', kind: 'dev', purpose: '模块打包器' },
  'webpack-cli': { version: '^6.0.1', kind: 'dev', purpose: 'Webpack 命令行' },
  'webpack-dev-server': { version: '^5.2.0', kind: 'dev', purpose: 'Webpack 开发服务器' },
  'html-webpack-plugin': { version: '^5.6.3', kind: 'dev', purpose: '根据模板生成 HTML 入口' },
  'vue-loader': { version: '^17.4.2', kind: 'dev', purpose: 'Webpack 的 Vue 单文件组件加载器' },
  '@vue/compiler-sfc': { version: '^3.5.13', kind: 'dev', purpose: '编译 Vue 单文件组件' },
  'css-loader': { version: '^7.1.2', kind: 'dev', purpose: '解析 CSS 中的 import 与 url' },
  'style-loader': { version: '^4.0.0', kind: 'dev', purpose: '把 CSS 注入到页面' },
  'sass-loader': { version: '^16.0.4', kind: 'dev', purpose: '把 SCSS 编译成 CSS' },
  'ts-loader': { version: '^9.5.1', kind: 'dev', purpose: 'Webpack 下编译 TypeScript' },
  'babel-loader': { version: '^9.2.1', kind: 'dev', purpose: 'Webpack 下用 Babel 编译 JS/TSX' },
  '@babel/core': { version: '^7.26.0', kind: 'dev', purpose: 'Babel 核心' },
  '@babel/preset-env': { version: '^7.26.0', kind: 'dev', purpose: '按目标浏览器降级语法' },
  '@babel/preset-react': { version: '^7.26.3', kind: 'dev', purpose: '编译 JSX' },
  '@babel/preset-typescript': { version: '^7.26.0', kind: 'dev', purpose: '剥离 TypeScript 类型' },
  '@pmmmwh/react-refresh-webpack-plugin': {
    version: '^0.5.15',
    kind: 'dev',
    purpose: 'Webpack 下的 React 热更新',
  },
  'react-refresh': { version: '^0.14.2', kind: 'dev', purpose: 'React 热更新运行时' },

  // ===== 样式 =====
  sass: { version: '^1.87.0', kind: 'dev', purpose: 'SCSS 编译器' },
  tailwindcss: { version: '^3.4.17', kind: 'dev', purpose: '原子化 CSS 框架' },
  postcss: { version: '^8.4.49', kind: 'dev', purpose: 'CSS 后处理器，Tailwind 依赖它' },
  autoprefixer: { version: '^10.4.20', kind: 'dev', purpose: '自动补全浏览器前缀' },

  // ===== 规范与测试 =====
  eslint: { version: '^9.26.0', kind: 'dev', purpose: '代码规范检查' },
  '@eslint/js': { version: '^9.26.0', kind: 'dev', purpose: 'ESLint 官方基础规则集' },
  'eslint-plugin-vue': { version: '^10.1.0', kind: 'dev', purpose: 'Vue 单文件组件规则' },
  'eslint-plugin-react-hooks': { version: '^5.1.0', kind: 'dev', purpose: 'React Hooks 规则' },
  'eslint-plugin-react-refresh': { version: '^0.4.16', kind: 'dev', purpose: 'React 热更新规则' },
  'eslint-config-prettier': { version: '^10.1.2', kind: 'dev', purpose: '关闭与 Prettier 冲突的规则' },
  'typescript-eslint': { version: '^8.18.0', kind: 'dev', purpose: 'TypeScript 的 ESLint 规则与解析器' },
  globals: { version: '^16.0.0', kind: 'dev', purpose: '各运行环境的全局变量声明' },
  prettier: { version: '^3.4.2', kind: 'dev', purpose: '代码格式化' },
  vitest: { version: '^5.1.2', kind: 'dev', purpose: '基于 Vite 的单元测试框架' },
  jsdom: { version: '^25.0.1', kind: 'dev', purpose: '在 Node 中模拟浏览器 DOM' },
  '@vue/test-utils': { version: '^2.4.6', kind: 'dev', purpose: 'Vue 组件测试工具' },
  '@testing-library/react': { version: '^16.1.0', kind: 'dev', purpose: 'React 组件测试工具' },
  '@testing-library/jest-dom': { version: '^6.6.3', kind: 'dev', purpose: '补充 DOM 断言' },
  jest: { version: '^29.7.0', kind: 'dev', purpose: 'JavaScript 测试框架' },
  'jest-environment-jsdom': { version: '^29.7.0', kind: 'dev', purpose: 'Jest 的浏览器环境' },
  'babel-jest': { version: '^29.7.0', kind: 'dev', purpose: 'Jest 的 Babel 转换器' },
  '@vue/vue3-jest': { version: '^29.2.6', kind: 'dev', purpose: 'Jest 的 Vue 3 单文件组件转换器' },
  '@types/jest': { version: '^29.5.14', kind: 'dev', purpose: 'Jest 全局函数与断言类型' },
  '@playwright/test': { version: '^1.49.0', kind: 'dev', purpose: '端到端测试框架' },

  // ===== 工程化 =====
  husky: { version: '^9.1.7', kind: 'dev', purpose: 'Git 钩子管理' },
  'lint-staged': { version: '^15.2.11', kind: 'dev', purpose: '只检查暂存区文件' },
  '@commitlint/cli': { version: '^19.6.0', kind: 'dev', purpose: '校验提交信息格式' },
  '@commitlint/config-conventional': { version: '^19.6.0', kind: 'dev', purpose: 'Conventional Commits 规则集' },
};
