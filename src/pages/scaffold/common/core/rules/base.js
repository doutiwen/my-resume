// 基础规则：框架、语言、构建与包管理
//每条规则只声明“选中这个值时产出什么”，路径统一走 ctx.p / ctx.s。
import * as base from '../templates/base.js';

const file = (path, purpose, content, lang) => ({ path, purpose, content, lang });

// ===== Vue 3 =====
export const vueRule = {
  id: 'base/vue',
  label: 'Vue 3 基础工程',
  group: 'base',
  optionId: 'framework',
  valueId: 'vue',
  when: (ctx) => ctx.isVue,
  apply: (ctx) => {
    const nodes = [
      file(
        ctx.s(`App.vue`),
        '根组件：负责整体布局与路由出口，业务页面放在 views/ 下',
        base.appVue(ctx),
        'vue',
      ),
      file(
        ctx.s('components/BaseCard.vue'),
        '通用卡片组件：演示组件目录的职责，只接收标题与默认插槽',
        base.baseCardVue(ctx),
        'vue',
      ),
      file(
        ctx.s(`utils/format.${ctx.ext}`),
        '通用工具函数：日期格式化，被根组件与单元测试同时引用',
        base.utilsFormat(ctx),
        ctx.ext,
      ),
      file(ctx.s('assets/logo.svg'), '项目内的矢量标识，由根组件头部引用', base.logo(), 'svg'),
      file(ctx.p('public/favicon.svg'), '站点图标，避免浏览器请求 404', base.favicon(), 'svg'),
      file(ctx.p('.gitignore'), '忽略依赖、构建产物与本地环境文件', base.gitignore(), 'text'),
    ];

    // Webpack 的 HTML 入口放在 public/，由 html-webpack-plugin 读取
    if (ctx.isVite) {
      nodes.push(file(ctx.p('index.html'), 'HTML 入口：挂载应用并提供 Vite 的模块脚本', base.htmlIndex(ctx), 'html'));
    }

    const devDeps = ctx.isVite
      ? ['vite', '@vitejs/plugin-vue']
      : [
          'webpack',
          'webpack-cli',
          'webpack-dev-server',
          'vue-loader',
          '@vue/compiler-sfc',
          'html-webpack-plugin',
          'css-loader',
          'style-loader',
        ];

    if (ctx.isTS) {
      devDeps.push('typescript');
      if (ctx.isVite) devDeps.push('vue-tsc');
      if (ctx.isWebpack) devDeps.push('ts-loader');
    } else if (ctx.isWebpack) {
      devDeps.push('babel-loader', '@babel/core', '@babel/preset-env');
    }

    return { nodes, deps: ['vue'], devDeps };
  },
};

// ===== React 18 =====
export const reactRule = {
  id: 'base/react',
  label: 'React 18 基础工程',
  group: 'base',
  optionId: 'framework',
  valueId: 'react',
  when: (ctx) => ctx.isReact,
  apply: (ctx) => {
    const nodes = [
      file(
        ctx.s(`App.${ctx.jsxExt}`),
        '根组件：负责整体布局与路由出口，页面内容放在 pages/ 下',
        base.appReact(ctx),
        ctx.jsxExt,
      ),
      file(
        ctx.s(`components/BaseCard.${ctx.jsxExt}`),
        '通用卡片组件：演示组件目录的职责，只接收标题与 children',
        base.baseCardReact(ctx),
        ctx.jsxExt,
      ),
      file(ctx.s('components/BaseCard.css'), '卡片组件的局部样式', base.baseCardCss(), 'css'),
      file(
        ctx.s(`utils/format.${ctx.ext}`),
        '通用工具函数：日期格式化，被根组件与单元测试同时引用',
        base.utilsFormat(ctx),
        ctx.ext,
      ),
      file(ctx.s('assets/logo.svg'), '项目内的矢量标识，由根组件头部引用', base.logo(), 'svg'),
      file(ctx.p('public/favicon.svg'), '站点图标，避免浏览器请求 404', base.favicon(), 'svg'),
      file(ctx.p('.gitignore'), '忽略依赖、构建产物与本地环境文件', base.gitignore(), 'text'),
    ];

    if (ctx.isVite) {
      nodes.push(file(ctx.p('index.html'), 'HTML 入口：挂载应用并提供 Vite 的模块脚本', base.htmlIndex(ctx), 'html'));
    }

    const devDeps = ctx.isVite
      ? ['vite', '@vitejs/plugin-react']
      : [
          'webpack',
          'webpack-cli',
          'webpack-dev-server',
          'html-webpack-plugin',
          'css-loader',
          'style-loader',
        ];

    if (ctx.isTS) {
      devDeps.push('typescript', '@types/react', '@types/react-dom');
      if (ctx.isWebpack) devDeps.push('ts-loader');
    } else if (ctx.isWebpack) {
      devDeps.push(
        'babel-loader',
        '@babel/core',
        '@babel/preset-env',
        '@babel/preset-react',
      );
    }

    if (ctx.isWebpack && ctx.isReact) {
      devDeps.push('@pmmmwh/react-refresh-webpack-plugin', 'react-refresh');
    }

    return { nodes, deps: ['react', 'react-dom'], devDeps };
  },
};

// ===== TypeScript =====
export const tsRule = {
  id: 'base/typescript',
  label: 'TypeScript 配置',
  group: 'base',
  optionId: 'language',
  valueId: 'ts',
  when: (ctx) => ctx.isTS,
  apply: (ctx) => ({
    nodes: [
      file(ctx.p('tsconfig.json'), 'TypeScript 主配置：路径别名、严格模式与 JSX 选项', base.tsconfigJson(ctx), 'json'),
      ...(ctx.isVite
        ? [
            file(
              ctx.p('tsconfig.node.json'),
              '构建配置文件的 TypeScript 配置，避免 Node API 污染业务代码',
              base.tsconfigNodeJson(),
              'json',
            ),
          ]
        : []),
    ],
    devDeps: ['typescript', ...(ctx.isVue && ctx.isVite ? ['vue-tsc'] : [])],
  }),
};

// ===== Vite =====
export const viteRule = {
  id: 'base/vite',
  label: 'Vite 构建',
  group: 'base',
  optionId: 'bundler',
  valueId: 'vite',
  when: (ctx) => ctx.isVite,
  apply: (ctx) => ({
    nodes: ctx.isTS
      ? [
          file(
            ctx.s('vite-env.d.ts'),
            'Vite 客户端类型声明：提供 import.meta.env 与静态资源模块类型',
            base.viteEnvDts(ctx),
            'ts',
          ),
        ]
      : [],
    devDeps: ['vite', ...(ctx.isVue ? ['@vitejs/plugin-vue'] : ['@vitejs/plugin-react'])],
  }),
};

// ===== Webpack =====
export const webpackRule = {
  id: 'base/webpack',
  label: 'Webpack 5 构建',
  group: 'base',
  optionId: 'bundler',
  valueId: 'webpack',
  when: (ctx) => ctx.isWebpack,
  apply: (ctx) => {
    const nodes = [
      file(
        ctx.p('public/index.html'),
        'HTML 模板：由 html-webpack-plugin 注入打包后的脚本',
        base.htmlIndexWebpack(ctx),
        'html',
      ),
    ];

    // Webpack + TS 下静态资源与 CSS 没有内置类型声明，需要补充
    if (ctx.isTS) {
      nodes.push(
        file(
          ctx.s('declarations.d.ts'),
          '静态资源与样式模块的类型声明，补齐 Webpack 缺失的类型',
          `declare module '*.svg' {
  const src: string;
  export default src;
}

declare module '*.css' {
  const content: string;
  export default content;
}

declare module '*.scss' {
  const content: string;
  export default content;
}
`,
          'ts',
        ),
      );
    }

    return {
      nodes,
      devDeps: [
        'webpack',
        'webpack-cli',
        'webpack-dev-server',
        'html-webpack-plugin',
        'css-loader',
        'style-loader',
      ],
    };
  },
};

// ===== 包管理：只影响说明与命令，不产出文件 =====
function packageManagerRule(valueId, label) {
  return {
    id: `base/pm-${valueId}`,
    label,
    group: 'base',
    optionId: 'packageManager',
    valueId,
    when: (ctx) => ctx.selections.packageManager === valueId,
    apply: () => ({ nodes: [] }),
  };
}

export const pmPnpmRule = packageManagerRule('pnpm', 'pnpm 包管理');
export const pmNpmRule = packageManagerRule('npm', 'npm 包管理');
export const pmYarnRule = packageManagerRule('yarn', 'Yarn 包管理');

export const baseRules = [
  vueRule,
  reactRule,
  tsRule,
  viteRule,
  webpackRule,
  pmPnpmRule,
  pmNpmRule,
  pmYarnRule,
];
