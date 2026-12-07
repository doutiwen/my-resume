// 基础模板：HTML 入口、根组件、通用组件、工具函数、配置文件
// 所有函数只接收 ctx，返回文件内容字符串，不产生副作用。

// Vue 单文件组件的 script 标签：JS 项目不带 lang
export function vueScript(ctx, setup = true) {
  const lang = ctx.isTS ? ' lang="ts"' : '';
  return `<script${setup ? ' setup' : ''}${lang}>`;
}

// HTML 入口（Vite 放在项目根，Webpack 放在 public/）
export function htmlIndex(ctx) {
  const mountId = ctx.isVue ? 'app' : 'root';
  return `<!DOCTYPE html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>${ctx.projectName}</title>
  </head>
  <body>
    <div id="${mountId}"></div>
    <script type="module" src="./${ctx.ar(ctx.entryPath)}"></script>
  </body>
</html>
`;
}

// Webpack 的 HTML 模板由 html-webpack-plugin 读取
export function htmlIndexWebpack(ctx) {
  const mountId = ctx.isVue ? 'app' : 'root';
  return `<!DOCTYPE html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title><%= htmlWebpackPlugin.options.title %></title>
  </head>
  <body>
    <div id="${mountId}"></div>
  </body>
</html>
`;
}

// 站点图标：一个极简的圆环，避免脚手架里出现 404
export function favicon() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">
  <circle cx="16" cy="16" r="13" fill="none" stroke="#38e1c6" stroke-width="3" />
  <circle cx="16" cy="16" r="4" fill="#38e1c6" />
</svg>
`;
}

// 项目内的占位 logo，App 头部会引用它
export function logo() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect x="4" y="4" width="56" height="56" rx="14" fill="#0f1b2d" stroke="#38e1c6" stroke-width="3" />
  <path d="M20 40 L32 20 L44 40" fill="none" stroke="#38e1c6" stroke-width="4" stroke-linecap="round" />
</svg>
`;
}

// Vue 根组件（无路由）
export function appVue(ctx) {
  return `${vueScript(ctx)}
  import BaseCard from './components/BaseCard.vue';
  import { formatDate } from './utils/format';

  // 演示用：工具函数同时被 App 与单测引用，保证产物里的代码不是摆设
  const today = formatDate(Date.now());
</script>

<template>
  <div class="app-shell">
    <header class="app-header">
      <img class="app-logo" src="./assets/logo.svg" alt="logo" />
      <strong>${ctx.projectName}</strong>
      <span class="app-date">{{ today }}</span>
    </header>
    <main class="app-main">
      <BaseCard title="开始开发">
        <p>编辑 src/App.vue，开始搭建你的页面。</p>
      </BaseCard>
    </main>
  </div>
</template>
`;
}

// Vue 根组件（带路由）
export function appVueRouter(ctx) {
  return `${vueScript(ctx)}
  // 路由模式下根组件只做布局与出口，页面内容全部放在 views/
</script>

<template>
  <div class="app-shell">
    <header class="app-header">
      <img class="app-logo" src="./assets/logo.svg" alt="logo" />
      <strong>${ctx.projectName}</strong>
      <nav class="app-nav">
        <RouterLink to="/">首页</RouterLink>
        <RouterLink to="/about">关于</RouterLink>
      </nav>
    </header>
    <main class="app-main">
      <RouterView />
    </main>
  </div>
</template>
`;
}

// React 根组件（无路由）
export function appReact(ctx) {
  return `import logo from './assets/logo.svg';
import BaseCard from './components/BaseCard';
import { formatDate } from './utils/format';

// 根组件：无路由时只渲染一个示例卡片
export default function App() {
  const today = formatDate(Date.now());

  return (
    <div className="app-shell">
      <header className="app-header">
        <img className="app-logo" src={logo} alt="logo" />
        <strong>${ctx.projectName}</strong>
        <span className="app-date">{today}</span>
      </header>
      <main className="app-main">
        <BaseCard title="开始开发">
          <p>编辑 src/App.tsx，开始搭建你的页面。</p>
        </BaseCard>
      </main>
    </div>
  );
}
`;
}

// React 根组件（带路由）：作为路由的布局组件，用 Outlet 渲染子路由
export function appReactRouter(ctx) {
  return `import logo from './assets/logo.svg';
import { NavLink, Outlet } from 'react-router-dom';

// 路由模式下根组件只做布局与出口，页面内容全部放在 pages/
export default function App() {
  return (
    <div className="app-shell">
      <header className="app-header">
        <img className="app-logo" src={logo} alt="logo" />
        <strong>${ctx.projectName}</strong>
        <nav className="app-nav">
          <NavLink to="/">首页</NavLink>
          <NavLink to="/about">关于</NavLink>
        </nav>
      </header>
      <main className="app-main">
        <Outlet />
      </main>
    </div>
  );
}
`;
}

// Vue 通用卡片组件
export function baseCardVue(ctx) {
  const props = ctx.isTS
    ? `  // 通用卡片：只关心标题与插槽，不绑定业务
  defineProps<{ title: string }>();`
    : `  // 通用卡片：只关心标题与插槽，不绑定业务
  defineProps({ title: { type: String, required: true } });`;
  const uiImport = ctx.isMonorepo ? `  import { uiTokens } from '@my/ui';\n` : '';
  const styleBinding = ctx.isMonorepo ? ' :style="{ borderRadius: uiTokens.radius }"' : '';
  return `${vueScript(ctx)}
${uiImport}${props}
</script>

<template>
  <section class="base-card"${styleBinding}>
    <h2 class="base-card__title">{{ title }}</h2>
    <div class="base-card__body">
      <slot />
    </div>
  </section>
</template>

<style scoped>
.base-card {
  padding: 20px;
  border: 1px solid #d9e2ef;
  background: #fff;
}
.base-card__title {
  margin: 0 0 12px;
  font-size: 16px;
}
</style>
`;
}

// React 通用卡片组件
export function baseCardReact(ctx) {
  const props = ctx.isTS
    ? `import type { ReactNode } from 'react';

interface BaseCardProps {
  title: string;
  children?: ReactNode;
}

// 通用卡片：只关心标题与插槽，不绑定业务
export default function BaseCard({ title, children }: BaseCardProps) {`
    : `// 通用卡片：只关心标题与插槽，不绑定业务
export default function BaseCard({ title, children }) {`;
  const uiImport = ctx.isMonorepo ? `import { uiTokens } from '@my/ui';\n` : '';
  const styleProp = ctx.isMonorepo ? ` style={{ borderRadius: uiTokens.radius }}` : '';
  return `import './BaseCard.css';
${uiImport}${props}
  return (
    <section className="base-card"${styleProp}>
      <h2 className="base-card__title">{title}</h2>
      <div className="base-card__body">{children}</div>
    </section>
  );
}
`;
}

// React 卡片配套样式
export function baseCardCss() {
  return `.base-card {
  padding: 20px;
  border: 1px solid #d9e2ef;
  background: #fff;
}

.base-card__title {
  margin: 0 0 12px;
  font-size: 16px;
}
`;
}

// 通用工具函数：日期格式化
export function utilsFormat(ctx) {
  if (ctx.isTS) {
    return `// 通用工具：日期格式化
// 单测与组件都会引用它，避免生成没有被使用的样例代码
export function formatDate(input: Date | number, locale = 'zh-CN'): string {
  return new Intl.DateTimeFormat(locale).format(input);
}
`;
  }
  return `// 通用工具：日期格式化
// 单测与组件都会引用它，避免生成没有被使用的样例代码
export function formatDate(input, locale = 'zh-CN') {
  return new Intl.DateTimeFormat(locale).format(input);
}
`;
}

// .gitignore
export function gitignore() {
  return `node_modules
dist
dist-ssr
coverage
*.local
.DS_Store
.idea
.vscode/*
!.vscode/extensions.json
*.log
`;
}

// TypeScript 主配置
export function tsconfigJson(ctx) {
  const jsx = ctx.isVue ? 'preserve' : 'react-jsx';
  const includes = ctx.isVue
    ? `  "include": ["src/**/*.ts", "src/**/*.tsx", "src/**/*.vue", "src/**/*.d.ts"]`
    : `  "include": ["src/**/*.ts", "src/**/*.tsx", "src/**/*.d.ts"]`;
  const references = ctx.isVite
    ? `,\n  "references": [{ "path": "./tsconfig.node.json" }]`
    : '';
  return `{
  "compilerOptions": {
    "target": "ES2020",
    "useDefineForClassFields": true,
    "module": "ESNext",
    "lib": ["ES2020", "DOM", "DOM.Iterable"],
    "skipLibCheck": true,
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "resolveJsonModule": true,
    "isolatedModules": true,
    "noEmit": true,
    "jsx": "${jsx}",
    "strict": true,
    "baseUrl": ".",
    "paths": {
      "@/*": ["src/*"]
    }
  },
${includes}${references}
}
`;
}

// TypeScript 的 Node 配置：只编译构建配置文件
export function tsconfigNodeJson() {
  return `{
  "compilerOptions": {
    "composite": true,
    "skipLibCheck": true,
    "module": "ESNext",
    "moduleResolution": "bundler",
    "allowSyntheticDefaultImports": true,
    "strict": true
  },
  "include": ["vite.config.ts"]
}
`;
}

// Vite 客户端类型声明
export function viteEnvDts(ctx) {
  const envBlock = ctx.selections.env === 'env'
    ? `
interface ImportMetaEnv {
  readonly VITE_APP_TITLE: string;
  readonly VITE_API_BASE: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
`
    : '';
  return `/// <reference types="vite/client" />
${envBlock}`;
}

// 项目说明：由 compose 在最后拼出完整技术栈后调用
export function readme(ctx, stackLines, scripts) {
  const scriptRows = scripts
    .map((item) => `| \`${item.name}\` | ${item.desc} |`)
    .join('\n');
  return `# ${ctx.projectName}

由「可视化脚手架配置台」推导生成的演示工程，未写入真实磁盘。

## 技术栈

${stackLines.map((line) => `- ${line}`).join('\n')}

## 目录约定

- \`src/\`：业务源码，页面、组件、状态、请求都按职责分目录
- \`public/\`：不参与编译的静态资源
- \`tests/\`：单元测试；端到端测试放在 \`e2e/\`

## 常用命令

| 命令 | 说明 |
| --- | --- |
${scriptRows}

## 说明

依赖版本取自脚手架内置的版本目录，并非实时最新版本；生成结果只用于演示工程结构，不包含真实业务实现。
`;
}
