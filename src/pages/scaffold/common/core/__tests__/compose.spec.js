import { describe, expect, it } from 'vitest';
import { composeProject, resolveSelections } from '../compose.js';
import { PRESETS } from '../../presets.js';

const composePreset = (presetId) => {
  const preset = PRESETS.find((item) => item.id === presetId);
  return composeProject(preset.selections);
};

describe('S 组：项目合成', () => {
  it('S1 四个预设都能无冲突生成', () => {
    PRESETS.forEach((preset) => {
      const project = composeProject(preset.selections);
      expect(project.errorCount, `${preset.id} 存在自检错误`).toBe(0);
      expect(project.stats.files).toBeGreaterThan(0);
      expect(project.packageJson.scripts.dev).toBeTruthy();
      expect(project.packageJson.scripts.build).toBeTruthy();
    });
  });

  it('S2 Vue 预设不会出现 React 专属文件', () => {
    const project = composePreset('vue-admin');
    const paths = project.nodes.map((node) => node.path);
    expect(paths.some((path) => path.includes('router/index.ts'))).toBe(true);
    expect(paths.some((path) => path.includes('router/index.tsx'))).toBe(false);
    expect(paths.some((path) => path.includes('pages/Home'))).toBe(false);
  });

  it('S3 React 预设生成 tsx 入口与页面', () => {
    const project = composePreset('react-admin');
    const paths = project.nodes.map((node) => node.path);
    expect(paths).toContain('src/main.tsx');
    expect(paths).toContain('src/router/index.tsx');
    expect(paths).toContain('src/pages/Home.tsx');
    expect(paths.some((path) => path.endsWith('.vue'))).toBe(false);
  });

  it('S4 Monorepo 把应用放进 apps/web 并生成内部包', () => {
    const project = composePreset('monorepo');
    const paths = project.nodes.map((node) => node.path);
    expect(paths).toContain('apps/web/src/main.ts');
    expect(paths).toContain('pnpm-workspace.yaml');
    expect(paths).toContain('packages/utils/src/index.ts');

    const appPackage = project.nodes.find((node) => node.path === 'apps/web/package.json');
    const pkg = JSON.parse(appPackage.content);
    expect(pkg.name).toBe('@my/web');
    expect(pkg.dependencies['@my/utils']).toBe('workspace:*');
  });

  it('S5 文件带溯源：路由文件能追溯到对应规则', () => {
    const project = composePreset('vue-admin');
    const routerNode = project.nodes.find((node) => node.path === 'src/router/index.ts');
    expect(routerNode.traces.some((trace) => trace.ruleId === 'arch/router-vue')).toBe(true);

    const entryNode = project.nodes.find((node) => node.path === 'src/main.ts');
    expect(entryNode.traces.some((trace) => trace.ruleId === 'arch/router-vue')).toBe(true);
    expect(entryNode.traces.some((trace) => trace.ruleId === 'arch/state-pinia')).toBe(true);
  });

  it('S6 片段装配：入口同时包含路由、状态与样式注册', () => {
    const project = composePreset('vue-admin');
    const entry = project.nodes.find((node) => node.path === 'src/main.ts');
    expect(entry.content).toContain("import router from './router'");
    expect(entry.content).toContain('app.use(router)');
    expect(entry.content).toContain("import pinia from './stores'");
    expect(entry.content).toContain("import './styles/main.scss'");
  });

  it('S7 规则日志记录启用与未启用原因', () => {
    const project = composePreset('vue-site');
    const vueRule = project.ruleLog.find((item) => item.id === 'base/vue');
    const reactRule = project.ruleLog.find((item) => item.id === 'base/react');
    expect(vueRule.active).toBe(true);
    expect(reactRule.active).toBe(false);
    expect(reactRule.reason).toContain('React');
  });
});

describe('R 组：取值修正', () => {
  it('R1 切换框架后，专属选项自动替换', () => {
    const { selections, adjustments } = resolveSelections({ framework: 'react' });
    expect(selections.framework).toBe('react');
    expect(selections.router).toBe('react-router');
    expect(selections.state).toBe('zustand');
    expect(selections.ui).toBe('antd');
    expect(adjustments.length).toBeGreaterThan(0);
  });

  it('R2 权限依赖路由：没有路由时自动补上', () => {
    const { selections } = resolveSelections({ framework: 'vue', router: 'none', auth: 'guard' });
    expect(selections.router).toBe('vue-router');
    expect(selections.auth).toBe('guard');
  });

  it('R3 Monorepo 依赖 pnpm：选择 npm 会被纠正', () => {
    const { selections, adjustments } = resolveSelections({
      framework: 'vue',
      packageManager: 'npm',
      monorepo: 'workspace',
    });
    expect(selections.packageManager).toBe('pnpm');
    expect(adjustments.some((item) => item.optionId === 'packageManager')).toBe(true);
  });

  it('R4 未知框架回退为 Vue', () => {
    const { selections, adjustments } = resolveSelections({ framework: 'svelte' });
    expect(selections.framework).toBe('vue');
    expect(adjustments[0].optionId).toBe('framework');
  });
});
