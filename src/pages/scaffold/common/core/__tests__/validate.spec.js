import { describe, expect, it } from 'vitest';
import { validateProject } from '../validate.js';
import { composeProject } from '../compose.js';
import { PRESETS } from '../../presets.js';

const baseProject = () => ({
  ctx: {
    entryPath: 'src/main.ts',
    routerPath: 'src/router/index.ts',
    hasRouter: false,
    isVue: true,
    isMonorepo: false,
    selections: { state: 'none', packageManager: 'pnpm', test: 'none', ui: 'none' },
  },
  nodes: [
    {
      path: 'src/main.ts',
      lang: 'ts',
      content: "import lodash from 'lodash';\nimport './missing';\n",
    },
  ],
  packageJson: {
    dependencies: {},
    devDependencies: {},
    scripts: { dev: 'vite', build: 'vite build' },
  },
  missingCatalog: [],
  adjustments: [],
});

describe('V 组：一致性自检', () => {
  it('V1 未声明的依赖会被指出', () => {
    const { checks } = validateProject(baseProject());
    const check = checks.find((item) => item.id === 'dependency-missing');
    expect(check).toBeTruthy();
    expect(check.message).toContain('lodash');
  });

  it('V2 相对引用缺失会被指出', () => {
    const { checks } = validateProject(baseProject());
    expect(checks.some((item) => item.id === 'file-missing')).toBe(true);
  });

  it('V3 缺少构建脚本会被指出', () => {
    const project = baseProject();
    project.packageJson.scripts = {};
    const { checks } = validateProject(project);
    expect(checks.filter((item) => item.id === 'script-missing')).toHaveLength(2);
  });

  it('V4 版本目录缺失会被指出', () => {
    const project = baseProject();
    project.missingCatalog = ['some-lib'];
    const { checks } = validateProject(project);
    expect(checks.some((item) => item.id === 'catalog-missing')).toBe(true);
  });

  it('V5 所有预设都没有 error 级问题', () => {
    PRESETS.forEach((preset) => {
      const project = composeProject(preset.selections);
      const errors = project.checks.filter((item) => item.level === 'error');
      expect(errors, `${preset.id}: ${errors.map((item) => item.message).join('; ')}`).toHaveLength(0);
    });
  });

  it('V6 自动调整会以 info 级别出现在体检报告里', () => {
    const project = composeProject({ framework: 'react' });
    expect(project.checks.some((item) => item.id === 'adjustment')).toBe(true);
  });
});
