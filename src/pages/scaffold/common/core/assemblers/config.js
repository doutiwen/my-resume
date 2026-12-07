// 配置装配器：把各规则贡献的片段拼成完整文件
// 这是「片段合成」的核心：同一个入口文件、构建配置会被多个选项修改，
// 因此不能由某个选项整文件覆盖，只能按片段累积后统一渲染。

// 片段排序：数字小的先出现，保证 import 稳定
function sortFragments(fragments = []) {
  return [...fragments].sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
}

function uniqueBy(items, key) {
  const seen = new Set();
  return items.filter((item) => {
    const value = item[key];
    if (seen.has(value)) return false;
    seen.add(value);
    return true;
  });
}

// 生成入口文件：Vue 是 createApp + app.use，React 是 createRoot
export function assembleEntry(ctx, fragments = []) {
  const sorted = sortFragments(fragments);
  const imports = uniqueBy(
    sorted.filter((f) => f.kind === 'import').map((f) => ({ code: f.code })),
    'code',
  ).map((f) => f.code);
  const bodies = uniqueBy(
    sorted.filter((f) => f.kind === 'body').map((f) => ({ code: f.code })),
    'code',
  ).map((f) => f.code);

  if (ctx.isVue) {
    const lines = [
      `import { createApp } from 'vue';`,
      `import App from './App.vue';`,
      ...imports,
      '',
      'const app = createApp(App);',
      ...(bodies.length ? ['', ...bodies] : []),
      '',
      "app.mount('#app');",
      '',
    ];
    return lines.join('\n');
  }

  // React：有路由时入口渲染 RouterProvider，App 作为布局组件由路由承载
  const reactImports = [
    `import React from 'react';`,
    `import ReactDOM from 'react-dom/client';`,
    `import App from './App';`,
  ];
  if (ctx.hasRouter) {
    reactImports.push(`import { RouterProvider } from 'react-router-dom';`);
    reactImports.push(`import { router } from './router';`);
  }
  const allImports = [...new Set([...reactImports, ...imports])];

  const mountTarget = ctx.isTS ? "document.getElementById('root')!" : "document.getElementById('root')";
  const tree = ctx.hasRouter
    ? `      <RouterProvider router={router} />`
    : `      <App />`;
  const reactBody = [
    ...allImports,
    '',
    `ReactDOM.createRoot(${mountTarget}).render(`,
    '  <React.StrictMode>',
    tree,
    '  </React.StrictMode>,',
    ');',
    ...(bodies.length ? ['', ...bodies] : []),
    '',
  ];
  return reactBody.join('\n');
}

// 生成 Vite 配置
export function assembleViteConfig(ctx, fragments = []) {
  const sorted = sortFragments(fragments);
  const extraImports = uniqueBy(
    sorted.filter((f) => f.kind === 'import').map((f) => ({ code: f.code })),
    'code',
  ).map((f) => f.code);
  const extraPlugins = uniqueBy(
    sorted.filter((f) => f.kind === 'plugin').map((f) => ({ code: f.code })),
    'code',
  ).map((f) => f.code);

  const frameworkImport = ctx.isVue ? `import vue from '@vitejs/plugin-vue';` : `import react from '@vitejs/plugin-react';`;
  const frameworkPlugin = ctx.isVue ? 'vue()' : 'react()';
  const plugins = [frameworkPlugin, ...extraPlugins];

  const aliasLines = [`      '@': fileURLToPath(new URL('./src', import.meta.url)),`];
  if (ctx.isMonorepo) {
    // Monorepo 下把内部包也加入别名，编辑器与构建都能解析
    aliasLines.push(
      `      '@ui': fileURLToPath(new URL('../../packages/ui/src', import.meta.url)),`,
    );
  }

  return `import { defineConfig } from 'vite';
import { fileURLToPath, URL } from 'node:url';
${frameworkImport}
${extraImports.join('\n')}

export default defineConfig({
  plugins: [${plugins.join(', ')}],
  resolve: {
    alias: {
${aliasLines.join('\n')}
    },
  },
  server: {
    port: 5173,
    host: true,
    // 开发环境代理：前端只写 /api，真实地址由这里转发
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
    },
  },
  build: {
    sourcemap: false,
    chunkSizeWarningLimit: 1500,
  },
});
`;
}

// 生成 Webpack 配置（CommonJS，避免受 package.json type 影响）
export function assembleWebpackConfig(ctx, fragments = []) {
  const sorted = sortFragments(fragments);
  const extraPlugins = uniqueBy(
    sorted.filter((f) => f.kind === 'plugin').map((f) => ({ code: f.code })),
    'code',
  ).map((f) => f.code);

  const entryRel = ctx.entryPath.replace(`${ctx.appRoot}/`, '');
  const lines = [
    `const path = require('node:path');`,
    `const HtmlWebpackPlugin = require('html-webpack-plugin');`,
  ];
  if (ctx.isVue) {
    lines.push(`const { VueLoaderPlugin } = require('vue-loader');`);
  }
  if (ctx.isReact) {
    lines.push(`const ReactRefreshWebpackPlugin = require('@pmmmwh/react-refresh-webpack-plugin');`);
  }
  lines.push('');

  const rules = [];
  if (ctx.isVue) {
    rules.push(`      {
        test: /\\.vue$/,
        loader: 'vue-loader',
      },`);
    if (ctx.isTS) {
      rules.push(`      {
        test: /\\.tsx?$/,
        loader: 'ts-loader',
        options: { appendTsSuffixTo: [/\\.vue$/] },
        exclude: /node_modules/,
      },`);
    } else {
      rules.push(`      {
        test: /\\.js$/,
        loader: 'babel-loader',
        options: { presets: ['@babel/preset-env'] },
        exclude: /node_modules/,
      },`);
    }
  } else if (ctx.isTS) {
    rules.push(`      {
        test: /\\.tsx?$/,
        loader: 'ts-loader',
        exclude: /node_modules/,
      },`);
  } else {
    rules.push(`      {
        test: /\\.jsx?$/,
        loader: 'babel-loader',
        options: { presets: ['@babel/preset-env', ['@babel/preset-react', { runtime: 'automatic' }]] },
        exclude: /node_modules/,
      },`);
  }

  const cssLoaders = ["'style-loader'", "'css-loader'"];
  if (ctx.selections.style === 'scss') cssLoaders.push("'sass-loader'");
  rules.push(`      {
        test: /\\.css$/,
        use: [${cssLoaders.join(', ')}],
      },`);
  if (ctx.selections.style === 'scss') {
    rules.push(`      {
        test: /\\.scss$/,
        use: [${cssLoaders.join(', ')}],
      },`);
  }
  rules.push(`      {
        test: /\\.(svg|png|jpg|jpeg|gif|webp)$/i,
        type: 'asset/resource',
      },`);

  const plugins = [
    `    new HtmlWebpackPlugin({
      template: './public/index.html',
      title: '${ctx.projectName}',
    }),`,
  ];
  if (ctx.isVue) plugins.push('    new VueLoaderPlugin(),');
  if (ctx.isReact) plugins.push('    new ReactRefreshWebpackPlugin(),');
  plugins.push(...extraPlugins);

  const extensions = ctx.isTS
    ? "['.ts', '.tsx', '.js', '.jsx', '.vue', '.json']"
    : "['.js', '.jsx', '.vue', '.json']";

  lines.push(`module.exports = {
  mode: process.env.NODE_ENV === 'production' ? 'production' : 'development',
  entry: './${entryRel}',
  output: {
    path: path.resolve(__dirname, 'dist'),
    filename: 'assets/[name].[contenthash].js',
    publicPath: '/',
    clean: true,
  },
  resolve: {
    extensions: ${extensions},
    alias: {
      '@': path.resolve(__dirname, 'src'),
    },
  },
  module: {
    rules: [
${rules.join('\n')}
    ],
  },
  plugins: [
${plugins.join('\n')}
  ],
  devServer: {
    port: 8080,
    hot: true,
    historyApiFallback: true,
    proxy: [
      {
        context: ['/api'],
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
    ],
  },
  devtool: 'source-map',
};
`);
  return lines.join('\n');
}

// 生成 package.json 对象：依赖来自规则汇总，脚本按选择推导
export function buildPackageJson(ctx, deps, devDeps, catalog) {
  const scripts = {};
  const isVite = ctx.isVite;

  scripts.dev = isVite ? 'vite' : 'webpack serve --mode development';
  if (isVite) {
    if (ctx.isTS && ctx.isVue) {
      scripts.build = 'vue-tsc --noEmit && vite build';
    } else if (ctx.isTS) {
      scripts.build = 'tsc --noEmit && vite build';
    } else {
      scripts.build = 'vite build';
    }
    scripts.preview = 'vite preview';
  } else {
    scripts.build = 'webpack --mode production';
  }

  if (ctx.selections.lint === 'eslint') {
    scripts.lint = 'eslint .';
    scripts.format = 'prettier --write .';
  }

  if (ctx.selections.test === 'vitest') {
    scripts.test = 'vitest run';
    scripts['test:watch'] = 'vitest';
  } else if (ctx.selections.test === 'jest') {
    scripts.test = 'jest';
  }

  if (ctx.selections.e2e === 'playwright') {
    scripts['test:e2e'] = 'playwright test';
  }

  if (ctx.selections.commit === 'husky') {
    scripts.prepare = 'husky';
  }

  const toVersionMap = (names) => {
    const map = {};
    [...new Set(names)].sort().forEach((name) => {
      const entry = catalog[name];
      if (!entry) return;
      map[name] = entry.version;
    });
    return map;
  };

  const pkg = {
    name: ctx.isMonorepo ? '@my/web' : ctx.projectName,
    private: true,
    version: '0.0.0',
    type: 'module',
    scripts,
  };

  const dependencyMap = toVersionMap(deps);
  const devDependencyMap = toVersionMap(devDeps);
  if (Object.keys(dependencyMap).length) pkg.dependencies = dependencyMap;
  if (Object.keys(devDependencyMap).length) pkg.devDependencies = devDependencyMap;

  if (ctx.selections.commit === 'husky') {
    const commands = [];
    if (ctx.selections.lint === 'eslint') commands.push('eslint --fix');
    commands.push('prettier --write');
    pkg['lint-staged'] = {
      '*.{js,ts,jsx,tsx,vue}': commands,
    };
  }

  return pkg;
}
