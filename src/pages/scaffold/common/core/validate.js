// 一致性自检：生成结果跑完后，检查依赖、文件引用、入口装配与结构矛盾
// 规则与选项层的 requires/conflicts 不在这里重复实现，这里只补跨文件的一致性检查。

const CODE_LANGS = new Set(['ts', 'tsx', 'js', 'jsx', 'vue']);

// 语言内置模块：不需要出现在 package.json
const BUILTINS = new Set(['fs', 'path', 'url', 'process', 'os', 'crypto', 'http', 'https', 'node:path', 'node:url', 'node:fs']);

const RESOLVE_EXTENSIONS = ['', '.ts', '.tsx', '.js', '.jsx', '.vue', '.json', '.css', '.scss', '.svg', '.png', '.md'];

// 把 a/../b 这类路径压平
export function normalizePath(path) {
  const segments = [];
  path.split('/').forEach((segment) => {
    if (!segment || segment === '.') return;
    if (segment === '..') segments.pop();
    else segments.push(segment);
  });
  return segments.join('/');
}

// 去掉注释，避免把注释里的 import 当成真实依赖
function stripComments(content) {
  return content.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

// 收集文件里的模块说明符
export function collectSpecifiers(content) {
  const text = stripComments(content);
  const specifiers = new Set();
  const patterns = [
    /(?:^|\n)\s*import\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g,
    /\brequire\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\bimport\(\s*['"]([^'"]+)['"]\s*\)/g,
  ];
  patterns.forEach((pattern) => {
    let match = pattern.exec(text);
    while (match) {
      specifiers.add(match[1]);
      match = pattern.exec(text);
    }
  });
  return [...specifiers];
}

// 从说明符里取出包名（支持 scoped 包）
export function toPackageName(specifier) {
  const parts = specifier.split('/');
  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
}

// 在生成的文件集合里解析相对路径
function resolveRelative(fromFile, specifier, fileSet) {
  const base = fromFile.split('/').slice(0, -1).join('/');
  const target = normalizePath(`${base}/${specifier}`);
  for (const ext of RESOLVE_EXTENSIONS) {
    if (fileSet.has(`${target}${ext}`)) return `${target}${ext}`;
    if (fileSet.has(`${target}/index${ext}`)) return `${target}/index${ext}`;
  }
  return null;
}

function pushCheck(list, check) {
  list.push({
    id: check.id,
    level: check.level,
    message: check.message,
    paths: check.paths || [],
    suggestion: check.suggestion || '',
  });
}

/**
 * 校验生成结果
 * @param {object} project compose 产出的项目对象
 * @returns {{checks: Array, errorCount: number, warnCount: number, infoCount: number}}
 */
export function validateProject(project) {
  const { ctx, nodes, packageJson, missingCatalog = [], adjustments = [] } = project;
  const checks = [];
  const filePaths = new Set(nodes.map((node) => node.path));
  const declared = new Set([
    ...Object.keys(packageJson.dependencies || {}),
    ...Object.keys(packageJson.devDependencies || {}),
  ]);

  // 1. 依赖与相对路径闭合
  nodes.forEach((node) => {
    if (!CODE_LANGS.has(node.lang)) return;
    collectSpecifiers(node.content).forEach((specifier) => {
      if (specifier.startsWith('.') || specifier.startsWith('/')) {
        if (specifier.startsWith('/')) return;
        if (!resolveRelative(node.path, specifier, filePaths)) {
          pushCheck(checks, {
            id: 'file-missing',
            level: 'error',
            message: `${node.path} 引用了不存在的文件 ${specifier}`,
            paths: [node.path],
            suggestion: '检查规则产出的文件路径是否与 import 一致',
          });
        }
        return;
      }
      if (specifier.startsWith('@/') || specifier.startsWith('~')) return;
      if (BUILTINS.has(specifier) || specifier.startsWith('node:')) return;
      const pkgName = toPackageName(specifier);
      if (!declared.has(pkgName)) {
        pushCheck(checks, {
          id: 'dependency-missing',
          level: 'error',
          message: `${node.path} 引用了未声明的依赖 ${pkgName}`,
          paths: [node.path],
          suggestion: `在 package.json 的依赖中加入 ${pkgName}`,
        });
      }
    });
  });

  // 2. 入口装配
  const entry = nodes.find((node) => node.path === ctx.entryPath);
  if (!entry) {
    pushCheck(checks, {
      id: 'entry-missing',
      level: 'error',
      message: '没有生成应用入口文件',
      paths: [],
      suggestion: '检查框架规则是否启用',
    });
  } else {
    if (ctx.hasRouter && !entry.content.includes('./router')) {
      pushCheck(checks, {
        id: 'router-entry',
        level: 'error',
        message: '已选择路由，但入口没有注册路由实例',
        paths: [entry.path],
        suggestion: '在入口中 import router 并 app.use(router)',
      });
    }
    if (ctx.isVue && ctx.selections.state === 'pinia' && !entry.content.includes('./stores')) {
      pushCheck(checks, {
        id: 'state-entry',
        level: 'error',
        message: '已选择 Pinia，但入口没有注册状态容器',
        paths: [entry.path],
        suggestion: '在入口中 import pinia 并 app.use(pinia)',
      });
    }
    if (!entry.content.includes('./styles')) {
      pushCheck(checks, {
        id: 'style-entry',
        level: 'warn',
        message: '入口没有引入全局样式',
        paths: [entry.path],
        suggestion: '在入口中引入 styles 下的样式文件',
      });
    }
  }

  // 3. 构建脚本
  const scripts = packageJson.scripts || {};
  ['dev', 'build'].forEach((name) => {
    if (!scripts[name]) {
      pushCheck(checks, {
        id: 'script-missing',
        level: 'error',
        message: `package.json 缺少 ${name} 脚本`,
        paths: [],
        suggestion: `补充 "${name}" 脚本`,
      });
    }
  });

  // 4. 结构矛盾
  const viewFiles = nodes.filter((node) => /\/(views|pages)\//.test(node.path));
  if (!ctx.hasRouter && viewFiles.length) {
    pushCheck(checks, {
      id: 'views-without-router',
      level: 'warn',
      message: '未选择路由，但生成了 views/pages 目录',
      paths: viewFiles.map((node) => node.path),
      suggestion: '单页结构应只保留根组件',
    });
  }

  if (ctx.isMonorepo && ctx.selections.packageManager !== 'pnpm') {
    pushCheck(checks, {
      id: 'monorepo-pnpm',
      level: 'error',
      message: 'pnpm workspace 必须使用 pnpm 作为包管理器',
      paths: ['pnpm-workspace.yaml'],
      suggestion: '把包管理器切换为 pnpm',
    });
  }

  // 5. 组合层面的提示
  if (ctx.isVite && ctx.selections.test === 'jest') {
    pushCheck(checks, {
      id: 'jest-with-vite',
      level: 'warn',
      message: 'Vite 项目使用 Jest 需要额外的 Babel 转换，建议改用 Vitest',
      paths: ['jest.config.cjs'],
      suggestion: '把单元测试切换为 Vitest',
    });
  }

  if (ctx.isWebpack && ctx.selections.ui !== 'none') {
    pushCheck(checks, {
      id: 'webpack-ui',
      level: 'info',
      message: 'Webpack 下组件库采用全量引入，未生成按需加载配置',
      paths: [],
      suggestion: '如需按需加载，可额外接入 babel-plugin-import',
    });
  }

  // 6. 版本目录缺失
  if (missingCatalog.length) {
    pushCheck(checks, {
      id: 'catalog-missing',
      level: 'error',
      message: `依赖版本目录缺少：${missingCatalog.join('、')}`,
      paths: ['package.json'],
      suggestion: '在 deps-catalog.js 中补充版本与用途',
    });
  }

  // 7. 自动调整记录：不是错误，但要让人看见
  adjustments.forEach((item) => {
    pushCheck(checks, {
      id: 'adjustment',
      level: 'info',
      message: `已自动调整选择：${item.reason}`,
      paths: [],
      suggestion: '',
    });
  });

  const order = { error: 0, warn: 1, info: 2 };
  checks.sort((a, b) => order[a.level] - order[b.level]);

  return {
    checks,
    errorCount: checks.filter((item) => item.level === 'error').length,
    warnCount: checks.filter((item) => item.level === 'warn').length,
    infoCount: checks.filter((item) => item.level === 'info').length,
  };
}
