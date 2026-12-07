// 工程化模板：规范、测试、提交、CI、容器、环境变量、Monorepo

// ===== ESLint（Flat Config） =====
export function eslintConfig(ctx) {
  const imports = [`import js from '@eslint/js';`, `import globals from 'globals';`];
  const spreads = ['  js.configs.recommended,'];

  if (ctx.isVue) {
    imports.push(`import pluginVue from 'eslint-plugin-vue';`);
    spreads.push(`  ...pluginVue.configs['flat/recommended'],`);
  }
  if (ctx.isReact) {
    imports.push(`import reactHooks from 'eslint-plugin-react-hooks';`);
    imports.push(`import reactRefresh from 'eslint-plugin-react-refresh';`);
  }
  if (ctx.isTS) {
    imports.push(`import tseslint from 'typescript-eslint';`);
    spreads.push(`  ...tseslint.configs.recommended,`);
  }
  imports.push(`import prettier from 'eslint-config-prettier';`);

  const plugins = ctx.isReact
    ? `  {
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      'no-unused-vars': 'off',
    },
  },`
    : `  {
    rules: {
      'vue/multi-word-component-names': 'off',
      'no-unused-vars': 'off',
    },
  },`;

  return `${imports.join('\n')}

export default [
  { ignores: ['dist', 'node_modules', 'coverage'] },
${spreads.join('\n')}
  {
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'module',
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    rules: {},
  },
${plugins}
  prettier,
];
`;
}

export function prettierrc() {
  return `{
  "semi": true,
  "singleQuote": true,
  "printWidth": 100,
  "trailingComma": "all"
}
`;
}

// ===== Vitest =====
export function vitestConfig(ctx) {
  const lang = ctx.isTS ? 'ts' : 'js';
  const pluginImport = ctx.isVue && ctx.isVite ? `import vue from '@vitejs/plugin-vue';\n` : '';
  const plugins = ctx.isVue && ctx.isVite ? '  plugins: [vue()],\n' : '';
  return `import { defineConfig } from 'vitest/config';
${pluginImport}
// 单测与业务共用一套别名，避免测试里出现 ../.. 的相对路径
export default defineConfig({
${plugins}  test: {
    environment: 'jsdom',
    globals: true,
    include: ['tests/**/*.spec.${lang}'],
  },
  resolve: {
    alias: {
      '@': new URL('./src', import.meta.url).pathname,
    },
  },
});
`;
}

// ===== Jest =====
export function jestConfig(ctx) {
  const transforms = [];
  if (ctx.isVue) {
    transforms.push(`    '^.+\\\\.vue$': '@vue/vue3-jest',`);
  }
  const presets = ['@babel/preset-env'];
  if (ctx.isTS) presets.push('@babel/preset-typescript');
  if (ctx.isReact) presets.push(['@babel/preset-react', { runtime: 'automatic' }]);
  const presetCode = presets
    .map((preset) => (Array.isArray(preset) ? JSON.stringify(preset) : JSON.stringify(preset)))
    .join(', ');
  transforms.push(`    '^.+\\\\.[jt]sx?$': ['babel-jest', { presets: [${presetCode}] }],`);

  return `/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'jsdom',
  roots: ['<rootDir>/tests'],
  testMatch: ['**/*.spec.[jt]s?(x)'],
  moduleFileExtensions: ['js', 'ts', 'jsx', 'tsx', 'json', 'vue'],
  moduleNameMapper: {
    '^@/(.*)$': '<rootDir>/src/$1',
  },
  transform: {
${transforms.join('\n')}
  },
};
`;
}

// 单元测试示例：引用真实的工具函数
export function unitTestExample(ctx) {
  const head = ctx.selections.test === 'jest' ? '' : `import { describe, expect, it } from 'vitest';\n`;
  return `${head}import { formatDate } from '../../src/utils/format';

describe('formatDate', () => {
  it('可以格式化时间戳', () => {
    expect(formatDate(new Date('2024-01-01T00:00:00Z'))).toContain('2024');
  });
});
`;
}

// ===== Playwright =====
export function playwrightConfig(ctx) {
  const port = ctx.isVite ? 5173 : 8080;
  const devCommand = ctx.selections.packageManager === 'npm' ? 'npm run dev' : `${ctx.selections.packageManager} dev`;
  return `import { defineConfig, devices } from '@playwright/test';

// 端到端测试：启动开发服务器后，用真实浏览器验证关键路径
export default defineConfig({
  testDir: './e2e',
  timeout: 30000,
  use: {
    baseURL: 'http://localhost:${port}',
    trace: 'on-first-retry',
  },
  webServer: {
    command: '${devCommand}',
    url: 'http://localhost:${port}',
    reuseExistingServer: true,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
`;
}

export function e2eExample() {
  return `import { expect, test } from '@playwright/test';

test('首页可以正常访问', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('body')).toBeVisible();
});
`;
}

// ===== 提交规范 =====
export function huskyPreCommit() {
  return `npx lint-staged
`;
}

export function huskyCommitMsg() {
  return `npx --no -- commitlint --edit "$1"
`;
}

export function commitlintConfig() {
  return `module.exports = {
  extends: ['@commitlint/config-conventional'],
};
`;
}

// ===== CI =====
export function ciWorkflow(ctx) {
  const pm = ctx.selections.packageManager;
  const installStep =
    pm === 'pnpm'
      ? `      - uses: pnpm/action-setup@v4
        with:
          version: 9
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: pnpm
      - run: pnpm install`
      : pm === 'yarn'
        ? `      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: yarn
      - run: yarn install`
        : `      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: npm
      - run: npm ci`;

  const runLint = ctx.selections.lint === 'eslint' ? `      - run: ${pm} run lint\n` : '';
  const runTest = ctx.selections.test !== 'none' ? `      - run: ${pm} run test\n` : '';

  return `name: CI

on:
  push:
    branches: [main]
  pull_request:

jobs:
  verify:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
${installStep}
${runLint}${runTest}      - run: ${pm} run build
`;
}

// ===== 容器 =====
export function dockerfile(ctx) {
  const pm = ctx.selections.packageManager;
  const installCommand = pm === 'pnpm' ? 'pnpm install' : pm === 'yarn' ? 'yarn install' : 'npm install';
  const buildCommand = ctx.isMonorepo ? 'pnpm --filter @my/web build' : `${pm} run build`;
  const distPath = ctx.isMonorepo ? 'apps/web/dist' : 'dist';
  return `# 多阶段构建：构建阶段只保留产物，运行阶段用 nginx 托管静态文件
FROM node:20-alpine AS build
WORKDIR /app
COPY . .
RUN ${installCommand}
RUN ${buildCommand}

FROM nginx:1.27-alpine
COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/${distPath} /usr/share/nginx/html
EXPOSE 80
`;
}

export function nginxConf() {
  return `server {
  listen 80;
  server_name _;
  root /usr/share/nginx/html;
  index index.html;

  # 单页应用：找不到文件时回退到 index.html，交给前端路由
  location / {
    try_files $uri $uri/ /index.html;
  }

  # 接口反向代理，避免前端直连后端域名
  location /api/ {
    proxy_pass http://backend:8080/;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
  }
}
`;
}

export function dockerignore() {
  return `node_modules
dist
coverage
.git
.idea
*.log
`;
}

// ===== 环境变量 =====
export function envBase(ctx) {
  return ctx.isVite
    ? `# 所有环境共享的变量，只有 VITE_ 前缀会暴露给客户端
VITE_APP_TITLE=${ctx.projectName}
`
    : `# Webpack 项目通过 DefinePlugin 注入，变量名不带前缀
APP_TITLE=${ctx.projectName}
`;
}

export function envDevelopment(ctx) {
  return ctx.isVite ? `VITE_API_BASE=/api\n` : `API_BASE=/api\n`;
}

export function envProduction(ctx) {
  return ctx.isVite ? `VITE_API_BASE=https://api.example.com\n` : `API_BASE=https://api.example.com\n`;
}

// ===== Monorepo =====
export function workspaceYaml() {
  return `packages:
  - 'apps/*'
  - 'packages/*'
`;
}

export function workspaceRootPackage(ctx) {
  const pm = 'pnpm';
  return `{
  "name": "my-workspace",
  "private": true,
  "version": "0.0.0",
  "scripts": {
    "dev": "${pm} --filter @my/web dev",
    "build": "${pm} --filter @my/web build",
    "lint": "${pm} --filter @my/web lint",
    "test": "${pm} --filter @my/web test"
  }
}
`;
}

export function utilsPackage() {
  return `{
  "name": "@my/utils",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "main": "src/index.ts",
  "types": "src/index.ts",
  "exports": {
    ".": "./src/index.ts"
  }
}
`;
}

export function uiPackage() {
  return `{
  "name": "@my/ui",
  "version": "0.0.0",
  "private": true,
  "type": "module",
  "main": "src/index.ts",
  "types": "src/index.ts",
  "exports": {
    ".": "./src/index.ts"
  }
}
`;
}

export function utilsIndex(ctx) {
  return `${ctx.isTS ? 'export function formatDate(input: Date | number, locale = \'zh-CN\'): string {\n  return new Intl.DateTimeFormat(locale).format(input);\n}\n' : 'export function formatDate(input, locale = \'zh-CN\') {\n  return new Intl.DateTimeFormat(locale).format(input);\n}\n'}`;
}

export function uiIndex() {
  return `// 设计变量包：跨应用共享圆角、间距等基础 token
export const uiTokens = {
  radius: '8px',
  spacing: '8px',
} as const;
`;
}

// Monorepo 下应用侧的工具文件改为转发，保证包边界真实存在
export function utilsReexport() {
  return `// 包边界演示：应用不直接实现工具函数，而是从内部包转发
export { formatDate } from '@my/utils';
`;
}
