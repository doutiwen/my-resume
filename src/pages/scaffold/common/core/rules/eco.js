// 生态规则：UI 组件库、样式方案、国际化、图表
import * as eco from '../templates/eco.js';

const file = (path, purpose, content, lang) => ({ path, purpose, content, lang });

// ===== Element Plus =====
export const elementPlusRule = {
  id: 'eco/ui-element-plus',
  label: 'Element Plus 组件库',
  group: 'eco',
  optionId: 'ui',
  valueId: 'element-plus',
  when: (ctx) => ctx.isVue && ctx.selections.ui === 'element-plus',
  apply: () => ({
    nodes: [],
    fragments: [
      { target: 'entry', kind: 'import', code: `import ElementPlus from 'element-plus';`, order: 40 },
      { target: 'entry', kind: 'import', code: `import 'element-plus/dist/index.css';`, order: 41 },
      { target: 'entry', kind: 'body', code: 'app.use(ElementPlus);', order: 40 },
    ],
    deps: ['element-plus'],
  }),
};

// ===== Naive UI =====
export const naiveRule = {
  id: 'eco/ui-naive',
  label: 'Naive UI 组件库',
  group: 'eco',
  optionId: 'ui',
  valueId: 'naive',
  when: (ctx) => ctx.isVue && ctx.selections.ui === 'naive',
  apply: () => ({
    nodes: [],
    fragments: [
      { target: 'entry', kind: 'import', code: `import naive from 'naive-ui';`, order: 40 },
      { target: 'entry', kind: 'body', code: 'app.use(naive);', order: 40 },
    ],
    deps: ['naive-ui'],
  }),
};

// ===== Ant Design =====
export const antdRule = {
  id: 'eco/ui-antd',
  label: 'Ant Design 组件库',
  group: 'eco',
  optionId: 'ui',
  valueId: 'antd',
  when: (ctx) => ctx.isReact && ctx.selections.ui === 'antd',
  apply: () => ({
    nodes: [],
    fragments: [
      { target: 'entry', kind: 'import', code: `import 'antd/dist/reset.css';`, order: 40 },
    ],
    deps: ['antd'],
  }),
};

export const noUiRule = {
  id: 'eco/ui-none',
  label: '不使用 UI 组件库',
  group: 'eco',
  optionId: 'ui',
  valueId: 'none',
  when: (ctx) => ctx.selections.ui === 'none',
  apply: () => ({ nodes: [] }),
};

// ===== SCSS =====
export const scssRule = {
  id: 'eco/style-scss',
  label: 'SCSS + CSS Modules',
  group: 'eco',
  optionId: 'style',
  valueId: 'scss',
  when: (ctx) => ctx.selections.style === 'scss',
  apply: (ctx) => ({
    nodes: [
      file(ctx.s('styles/variables.scss'), '设计变量：颜色、圆角与间距集中维护', eco.stylesScssVariables(), 'scss'),
      file(ctx.s('styles/main.scss'), '全局样式入口：变量、重置与布局样式', eco.stylesScss(), 'scss'),
    ],
    fragments: [
      { target: 'entry', kind: 'import', code: `import './styles/main.scss';`, order: 50 },
    ],
    devDeps: ['sass'],
  }),
};

// ===== 原生 CSS =====
export const cssRule = {
  id: 'eco/style-css',
  label: '原生 CSS',
  group: 'eco',
  optionId: 'style',
  valueId: 'css',
  when: (ctx) => ctx.selections.style === 'css',
  apply: (ctx) => ({
    nodes: [file(ctx.s('styles/main.css'), '全局样式入口：CSS 变量与基础布局', eco.stylesCss(), 'css')],
    fragments: [
      { target: 'entry', kind: 'import', code: `import './styles/main.css';`, order: 50 },
    ],
  }),
};

// ===== Tailwind =====
export const tailwindRule = {
  id: 'eco/style-tailwind',
  label: 'Tailwind CSS',
  group: 'eco',
  optionId: 'style',
  valueId: 'tailwind',
  when: (ctx) => ctx.selections.style === 'tailwind',
  apply: (ctx) => ({
    nodes: [
      file(ctx.s('styles/tailwind.css'), 'Tailwind 入口：三条指令加少量基础布局样式', eco.stylesTailwind(), 'css'),
      file(ctx.p('tailwind.config.cjs'), 'Tailwind 配置：扫描模板文件并扩展主题色', eco.tailwindConfig(), 'js'),
      file(ctx.p('postcss.config.cjs'), 'PostCSS 配置：接入 Tailwind 与浏览器前缀', eco.postcssConfig(), 'js'),
    ],
    fragments: [
      { target: 'entry', kind: 'import', code: `import './styles/tailwind.css';`, order: 50 },
    ],
    devDeps: ['tailwindcss', 'postcss', 'autoprefixer'],
  }),
};

// ===== 国际化 =====
export const i18nRule = {
  id: 'eco/i18n',
  label: '国际化',
  group: 'eco',
  optionId: 'i18n',
  valueId: 'i18n',
  when: (ctx) => ctx.hasI18n,
  apply: (ctx) => {
    const nodes = [
      file(
        ctx.s(`locales/index.${ctx.ext}`),
        '国际化入口：初始化语言包并导出实例',
        ctx.isVue ? eco.i18nVue() : eco.i18nReact(),
        ctx.ext,
      ),
      file(ctx.s(`locales/zh-CN.${ctx.ext}`), '中文语言包：按模块组织文案', eco.localesZh(), ctx.ext),
      file(ctx.s(`locales/en-US.${ctx.ext}`), '英文语言包：键名与中文保持一致', eco.localesEn(), ctx.ext),
    ];

    if (ctx.isVue) {
      return {
        nodes,
        fragments: [
          { target: 'entry', kind: 'import', code: `import i18n from './locales';`, order: 45 },
          { target: 'entry', kind: 'body', code: 'app.use(i18n);', order: 45 },
        ],
        deps: ['vue-i18n'],
      };
    }

    return {
      nodes,
      fragments: [
        { target: 'entry', kind: 'import', code: `import './locales';`, order: 45 },
      ],
      deps: ['i18next', 'react-i18next'],
    };
  },
};

export const noI18nRule = {
  id: 'eco/i18n-none',
  label: '不做国际化',
  group: 'eco',
  optionId: 'i18n',
  valueId: 'none',
  when: (ctx) => !ctx.hasI18n,
  apply: () => ({ nodes: [] }),
};

// ===== ECharts =====
export const echartsRule = {
  id: 'eco/visual-echarts',
  label: 'ECharts 图表容器',
  group: 'eco',
  optionId: 'visual',
  valueId: 'echarts',
  when: (ctx) => ctx.hasVisual,
  apply: (ctx) => {
    if (ctx.isVue) {
      return {
        nodes: [
          file(
            ctx.s('components/BaseChart.vue'),
            '图表容器：初始化、配置更新、ResizeObserver 自适应与销毁',
            eco.baseChartVue(ctx),
            'vue',
          ),
        ],
        deps: ['echarts'],
      };
    }
    return {
      nodes: [
        file(
          ctx.s(`components/BaseChart.${ctx.jsxExt}`),
          '图表容器：初始化、配置更新、ResizeObserver 自适应与销毁',
          eco.baseChartReact(ctx),
          ctx.jsxExt,
        ),
        file(ctx.s('components/BaseChart.css'), '图表容器的尺寸样式', eco.baseChartCss(), 'css'),
      ],
      deps: ['echarts'],
    };
  },
};

export const noVisualRule = {
  id: 'eco/visual-none',
  label: '不做数据可视化',
  group: 'eco',
  optionId: 'visual',
  valueId: 'none',
  when: (ctx) => !ctx.hasVisual,
  apply: () => ({ nodes: [] }),
};

export const ecoRules = [
  elementPlusRule,
  naiveRule,
  antdRule,
  noUiRule,
  scssRule,
  cssRule,
  tailwindRule,
  i18nRule,
  noI18nRule,
  echartsRule,
  noVisualRule,
];
