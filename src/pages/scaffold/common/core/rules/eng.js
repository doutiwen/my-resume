// 工程化规则：规范、测试、提交、CI、容器、环境变量、Monorepo
import * as eng from '../templates/eng.js';

const file = (path, purpose, content, lang) => ({ path, purpose, content, lang });

// ===== ESLint + Prettier =====
export const eslintRule = {
  id: 'eng/lint-eslint',
  label: 'ESLint + Prettier',
  group: 'eng',
  optionId: 'lint',
  valueId: 'eslint',
  when: (ctx) => ctx.selections.lint === 'eslint',
  apply: (ctx) => {
    const devDeps = ['eslint', '@eslint/js', 'globals', 'prettier', 'eslint-config-prettier'];
    if (ctx.isVue) devDeps.push('eslint-plugin-vue');
    if (ctx.isReact) devDeps.push('eslint-plugin-react-hooks', 'eslint-plugin-react-refresh');
    if (ctx.isTS) devDeps.push('typescript-eslint');
    return {
      nodes: [
        file(ctx.p('eslint.config.js'), 'ESLint Flat Config：按框架启用插件并关闭与 Prettier 冲突的规则', eng.eslintConfig(ctx), 'js'),
        file(ctx.p('.prettierrc'), 'Prettier 格式配置：分号、单引号与行宽', eng.prettierrc(), 'json'),
      ],
      devDeps,
    };
  },
};

export const noLintRule = {
  id: 'eng/lint-none',
  label: '不启用代码规范',
  group: 'eng',
  optionId: 'lint',
  valueId: 'none',
  when: (ctx) => ctx.selections.lint === 'none',
  apply: () => ({ nodes: [] }),
};

// ===== Vitest =====
export const vitestRule = {
  id: 'eng/test-vitest',
  label: 'Vitest 单元测试',
  group: 'eng',
  optionId: 'test',
  valueId: 'vitest',
  when: (ctx) => ctx.selections.test === 'vitest',
  apply: (ctx) => {
    const devDeps = ['vitest', 'jsdom'];
    if (ctx.isVue) devDeps.push('@vue/test-utils');
    if (ctx.isReact) devDeps.push('@testing-library/react', '@testing-library/jest-dom');
    return {
      nodes: [
        file(
          ctx.p(`vitest.config.${ctx.isTS ? 'ts' : 'js'}`),
          '单测配置：jsdom 环境与路径别名，复用 Vite 的 Vue 插件',
          eng.vitestConfig(ctx),
          ctx.isTS ? 'ts' : 'js',
        ),
        file(
          ctx.p(`tests/unit/format.spec.${ctx.ext}`),
          '单元测试示例：引用真实工具函数，保证测试不是空壳',
          eng.unitTestExample(ctx),
          ctx.ext,
        ),
      ],
      devDeps,
    };
  },
};

// ===== Jest =====
export const jestRule = {
  id: 'eng/test-jest',
  label: 'Jest 单元测试',
  group: 'eng',
  optionId: 'test',
  valueId: 'jest',
  when: (ctx) => ctx.selections.test === 'jest',
  apply: (ctx) => {
    const devDeps = ['jest', 'jest-environment-jsdom', 'babel-jest', '@babel/core', '@babel/preset-env'];
    if (ctx.isTS) devDeps.push('@babel/preset-typescript', '@types/jest');
    if (ctx.isVue) devDeps.push('@vue/vue3-jest', '@vue/test-utils');
    if (ctx.isReact) devDeps.push('@babel/preset-react', '@testing-library/react', '@testing-library/jest-dom');
    return {
      nodes: [
        file(ctx.p('jest.config.cjs'), 'Jest 配置：jsdom 环境、Babel 转换与路径别名', eng.jestConfig(ctx), 'js'),
        file(
          ctx.p(`tests/unit/format.spec.${ctx.ext}`),
          '单元测试示例：引用真实工具函数，保证测试不是空壳',
          eng.unitTestExample(ctx),
          ctx.ext,
        ),
      ],
      devDeps,
    };
  },
};

export const noTestRule = {
  id: 'eng/test-none',
  label: '不写单元测试',
  group: 'eng',
  optionId: 'test',
  valueId: 'none',
  when: (ctx) => ctx.selections.test === 'none',
  apply: () => ({ nodes: [] }),
};

// ===== Playwright =====
export const playwrightRule = {
  id: 'eng/e2e-playwright',
  label: 'Playwright 端到端测试',
  group: 'eng',
  optionId: 'e2e',
  valueId: 'playwright',
  when: (ctx) => ctx.selections.e2e === 'playwright',
  apply: (ctx) => ({
    nodes: [
      file(
        ctx.p('playwright.config.ts'),
        '端到端测试配置：自动启动开发服务器，失败时保留 trace',
        eng.playwrightConfig(ctx),
        'ts',
      ),
      file(ctx.p('e2e/home.spec.ts'), '端到端示例：验证首页可以正常访问', eng.e2eExample(), 'ts'),
    ],
    devDeps: ['@playwright/test'],
  }),
};

export const noE2eRule = {
  id: 'eng/e2e-none',
  label: '不做端到端测试',
  group: 'eng',
  optionId: 'e2e',
  valueId: 'none',
  when: (ctx) => ctx.selections.e2e === 'none',
  apply: () => ({ nodes: [] }),
};

// ===== husky + lint-staged + commitlint =====
export const huskyRule = {
  id: 'eng/commit-husky',
  label: '提交规范',
  group: 'eng',
  optionId: 'commit',
  valueId: 'husky',
  when: (ctx) => ctx.selections.commit === 'husky',
  apply: (ctx) => ({
    nodes: [
      file(ctx.p('.husky/pre-commit'), '提交前只检查暂存区文件，避免全量检查拖慢提交', eng.huskyPreCommit(), 'text'),
      file(ctx.p('.husky/commit-msg'), '提交信息校验：要求符合 Conventional Commits', eng.huskyCommitMsg(), 'text'),
      file(ctx.p('commitlint.config.cjs'), 'commitlint 规则集', eng.commitlintConfig(), 'js'),
    ],
    devDeps: ['husky', 'lint-staged', '@commitlint/cli', '@commitlint/config-conventional'],
  }),
};

export const noCommitRule = {
  id: 'eng/commit-none',
  label: '不启用提交规范',
  group: 'eng',
  optionId: 'commit',
  valueId: 'none',
  when: (ctx) => ctx.selections.commit === 'none',
  apply: () => ({ nodes: [] }),
};

// ===== GitHub Actions =====
export const ciRule = {
  id: 'eng/ci-github',
  label: 'GitHub Actions 流水线',
  group: 'eng',
  optionId: 'ci',
  valueId: 'github',
  when: (ctx) => ctx.selections.ci === 'github',
  apply: (ctx) => ({
    nodes: [
      file(
        ctx.p('.github/workflows/ci.yml'),
        'CI 流水线：安装依赖、规范检查、单元测试与生产构建',
        eng.ciWorkflow(ctx),
        'yaml',
      ),
    ],
  }),
};

export const noCiRule = {
  id: 'eng/ci-none',
  label: '不生成流水线',
  group: 'eng',
  optionId: 'ci',
  valueId: 'none',
  when: (ctx) => ctx.selections.ci === 'none',
  apply: () => ({ nodes: [] }),
};

// ===== Docker =====
export const dockerRule = {
  id: 'eng/container-docker',
  label: 'Docker + nginx 交付',
  group: 'eng',
  optionId: 'container',
  valueId: 'docker',
  when: (ctx) => ctx.selections.container === 'docker',
  apply: (ctx) => ({
    nodes: [
      file(ctx.p('Dockerfile'), '多阶段构建：Node 构建后交给 nginx 托管静态产物', eng.dockerfile(ctx), 'dockerfile'),
      file(ctx.p('deploy/nginx.conf'), 'nginx 配置：单页回退与接口反向代理', eng.nginxConf(), 'nginx'),
      file(ctx.p('.dockerignore'), '构建镜像时排除依赖与产物，减小上下文体积', eng.dockerignore(), 'text'),
    ],
  }),
};

export const noDockerRule = {
  id: 'eng/container-none',
  label: '不使用容器交付',
  group: 'eng',
  optionId: 'container',
  valueId: 'none',
  when: (ctx) => ctx.selections.container === 'none',
  apply: () => ({ nodes: [] }),
};

// ===== 环境变量 =====
export const envRule = {
  id: 'eng/env',
  label: '多环境变量',
  group: 'eng',
  optionId: 'env',
  valueId: 'env',
  when: (ctx) => ctx.selections.env === 'env',
  apply: (ctx) => ({
    nodes: [
      file(ctx.p('.env'), '所有环境共享的变量', eng.envBase(ctx), 'text'),
      file(ctx.p('.env.development'), '开发环境变量：接口走本地代理', eng.envDevelopment(ctx), 'text'),
      file(ctx.p('.env.production'), '生产环境变量：接口指向线上域名', eng.envProduction(ctx), 'text'),
    ],
  }),
};

export const noEnvRule = {
  id: 'eng/env-none',
  label: '不使用环境变量',
  group: 'eng',
  optionId: 'env',
  valueId: 'none',
  when: (ctx) => ctx.selections.env === 'none',
  apply: () => ({ nodes: [] }),
};

// ===== Monorepo =====
export const monorepoRule = {
  id: 'eng/monorepo-workspace',
  label: 'pnpm workspace 多包仓库',
  group: 'eng',
  optionId: 'monorepo',
  valueId: 'workspace',
  when: (ctx) => ctx.isMonorepo,
  apply: (ctx) => ({
    nodes: [
      file('pnpm-workspace.yaml', '声明 workspace 范围：apps 与 packages', eng.workspaceYaml(), 'yaml'),
      file('package.json', '仓库根 package.json：只放聚合脚本，不承载业务依赖', eng.workspaceRootPackage(ctx), 'json'),
      file('packages/utils/package.json', '内部工具包清单：通过 workspace 协议被应用引用', eng.utilsPackage(), 'json'),
      file('packages/utils/src/index.ts', '内部工具包入口：导出日期格式化能力', eng.utilsIndex(ctx), 'ts'),
      file('packages/ui/package.json', '内部 UI 包清单：导出设计变量', eng.uiPackage(), 'json'),
      file('packages/ui/src/index.ts', '内部 UI 包入口：圆角、间距等基础 token', eng.uiIndex(), 'ts'),
      {
        ...file(
          ctx.s(`utils/format.${ctx.ext}`),
          '包边界演示：应用不再自己实现工具函数，改为从 @my/utils 转发',
          eng.utilsReexport(),
          ctx.ext,
        ),
        replace: true,
      },
    ],
    deps: ['@my/utils', '@my/ui'],
  }),
};

export const noMonorepoRule = {
  id: 'eng/monorepo-none',
  label: '单包仓库',
  group: 'eng',
  optionId: 'monorepo',
  valueId: 'none',
  when: (ctx) => !ctx.isMonorepo,
  apply: () => ({ nodes: [] }),
};

export const engRules = [
  eslintRule,
  noLintRule,
  vitestRule,
  jestRule,
  noTestRule,
  playwrightRule,
  noE2eRule,
  huskyRule,
  noCommitRule,
  ciRule,
  noCiRule,
  dockerRule,
  noDockerRule,
  envRule,
  noEnvRule,
  monorepoRule,
  noMonorepoRule,
];
