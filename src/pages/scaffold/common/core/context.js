// 上下文：把一份选择摊平成规则和模板都能直接使用的标志位与路径助手
// 规则里不重复写 framework === 'vue' 这类判断，统一从这里取。

export function createContext(selections, projectName = 'my-app') {
  const isVue = selections.framework === 'vue';
  const isReact = !isVue;
  const isTS = selections.language === 'ts';
  const isVite = selections.bundler === 'vite';
  const isWebpack = !isVite;
  const hasRouter = selections.router !== 'none';
  const hasState = selections.state !== 'none';
  const hasAuth = selections.auth === 'guard';
  const hasI18n = selections.i18n === 'i18n';
  const hasVisual = selections.visual === 'echarts';
  const isMonorepo = selections.monorepo === 'workspace';

  // 语言与文件后缀
  const ext = isTS ? 'ts' : 'js';
  const jsxExt = isTS ? 'tsx' : 'jsx';
  const viewExt = isVue ? 'vue' : jsxExt;
  const entryExt = isVue ? ext : jsxExt;

  // Monorepo 时应用放在 apps/web，其余规则统一通过 p() / s() 拼路径
  const appRoot = isMonorepo ? 'apps/web' : '';
  const srcRoot = appRoot ? `${appRoot}/src` : 'src';

  // 项目相对路径
  const p = (path) => (appRoot ? `${appRoot}/${path}` : path);
  // 应用根目录内的相对路径（Monorepo 下去掉 apps/web 前缀）
  const ar = (path) => (appRoot && path.startsWith(`${appRoot}/`) ? path.slice(appRoot.length + 1) : path);
  // src 相对路径
  const s = (path) => `${srcRoot}/${path}`;

  return {
    projectName,
    selections,
    // 框架与语言
    isVue,
    isReact,
    isTS,
    isJS: !isTS,
    // 构建
    isVite,
    isWebpack,
    // 架构
    hasRouter,
    hasState,
    hasAuth,
    hasI18n,
    hasVisual,
    // 仓库
    isMonorepo,
    appRoot,
    srcRoot,
    // 后缀
    ext,
    jsxExt,
    viewExt,
    entryExt,
    // 路径助手
    p,
    ar,
    s,
    // 常用文件路径
    entryPath: s(`main.${entryExt}`),
    appPath: s(isVue ? 'App.vue' : `App.${jsxExt}`),
    routerPath: s(isVue ? `router/index.${ext}` : `router/index.${jsxExt}`),
    storePath: s(isVue ? `stores/index.${ext}` : `store/index.${ext}`),
    requestPath: s(`api/request.${ext}`),
    stylesEntry: s(
      selections.style === 'scss'
        ? 'styles/main.scss'
        : selections.style === 'tailwind'
          ? 'styles/tailwind.css'
          : 'styles/main.css',
    ),
    // 包管理器命令
    pmRun: selections.packageManager === 'npm' ? 'npm run' : selections.packageManager,
    installCommand:
      selections.packageManager === 'npm'
        ? 'npm install'
        : selections.packageManager === 'yarn'
          ? 'yarn'
          : 'pnpm install',
  };
}

// 生成一个安全的 npm 包名（用于 README 与 package.json）
export function toPackageName(name) {
  return String(name)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_.]/g, '-')
    .replace(/^-+|-+$/g, '') || 'my-app';
}
