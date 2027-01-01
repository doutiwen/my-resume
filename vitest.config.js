import { defineConfig } from 'vitest/config';

// 独立于应用的 vite.config.js：这些目录都是纯函数，不需要 Vue 与组件自动引入插件
export default defineConfig({
  test: {
    environment: 'node',
    include: [
      'src/pages/gisMap/common/**/__tests__/**/*.spec.js',
      'src/pages/lowCode/**/__tests__/**/*.spec.js',
      'src/pages/scaffold/**/__tests__/**/*.spec.js',
      'src/pages/tankGame/common/**/__tests__/**/*.spec.js',
      'src/pages/3D/common/**/__tests__/**/*.spec.js',
      'src/pages/txtResume/common/**/__tests__/**/*.spec.js',
    ],
  },
});
