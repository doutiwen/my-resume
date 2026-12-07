import { describe, expect, it } from 'vitest';
import { composeProject } from '../compose.js';
import { PRESETS } from '../../presets.js';

const composePreset = (presetId) => {
  const preset = PRESETS.find((item) => item.id === presetId);
  return composeProject(preset.selections);
};

describe('P 组：清单与依赖推导', () => {
  it('P1 依赖随选择变化', () => {
    const project = composePreset('vue-admin');
    const pkg = project.packageJson;
    expect(pkg.dependencies.vue).toBeTruthy();
    expect(pkg.dependencies['vue-router']).toBeTruthy();
    expect(pkg.dependencies.pinia).toBeTruthy();
    expect(pkg.dependencies['element-plus']).toBeTruthy();
    expect(pkg.dependencies.echarts).toBeTruthy();
  });

  it('P2 脚本随工程化选项变化', () => {
    const project = composePreset('vue-admin');
    const scripts = project.packageJson.scripts;
    expect(scripts.lint).toContain('eslint');
    expect(scripts.test).toContain('vitest');
    expect(scripts.prepare).toBe('husky');
  });

  it('P3 没有选择规范与测试时不生成对应脚本', () => {
    const project = composePreset('vue-site');
    const scripts = project.packageJson.scripts;
    expect(scripts.test).toBeUndefined();
    expect(scripts.lint).toBe('eslint .');
  });

  it('P4 所有依赖都能在版本目录里找到', () => {
    PRESETS.forEach((preset) => {
      const project = composeProject(preset.selections);
      expect(project.missingCatalog).toHaveLength(0);
    });
  });

  it('P5 依赖清单带用途说明与来源规则', () => {
    const project = composePreset('vue-admin');
    const vueDep = project.deps.find((item) => item.name === 'vue');
    expect(vueDep.purpose).toContain('Vue');
    expect(vueDep.rules).toContain('base/vue');
  });
});
