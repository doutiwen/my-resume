// 目录树：把扁平的路径列表还原成树，并为每个目录补上职责说明
// 目录职责优先用精确路径匹配，其次按目录名兜底，保证每个目录都有说明。

// 精确路径 → 职责
const DIR_PURPOSE_EXACT = {
  src: '业务源码根目录：页面、组件、状态、请求按职责分开放置',
  'src/components': '可复用的展示组件，不含业务请求与路由逻辑',
  'src/views': '路由页面组件，一个文件对应一条路由',
  'src/pages': '路由页面组件，一个文件对应一条路由',
  'src/router': '路由表与守卫，集中管理页面切换规则',
  'src/stores': 'Pinia 状态模块，按业务域拆分',
  'src/store': 'Zustand 状态模块，按业务域拆分',
  'src/api': '请求层：实例配置与按业务域拆分的接口文件',
  'src/locales': '国际化语言包与初始化入口',
  'src/styles': '全局样式、设计变量与样式入口',
  'src/assets': '参与构建的静态资源，如图标与图片',
  public: '不参与编译的静态资源，按原文件名直接对外提供',
  tests: '单元测试目录，测试文件与被测代码保持同名',
  'tests/unit': '工具函数与组件的单元测试',
  e2e: '端到端测试用例，在真实浏览器中运行',
  deploy: '部署相关配置，如 nginx 站点配置',
  '.github': 'GitHub 平台相关配置',
  '.github/workflows': 'CI 流水线定义，推送或合并请求时自动执行',
  '.husky': 'Git 钩子脚本，提交前与提交信息校验',
  packages: 'Monorepo 内部包，按可复用的领域能力拆分',
  'packages/utils': '内部工具包：跨应用复用的纯函数',
  'packages/ui': '内部 UI 包：跨应用共享的设计变量',
  'packages/utils/src': '工具包源码入口',
  'packages/ui/src': 'UI 包源码入口',
  apps: 'Monorepo 中的应用目录',
  'apps/web': 'Web 应用：可独立开发、构建与部署',
  'apps/web/src': '应用源码根目录：页面、组件、状态、请求按职责分开放置',
};

// 目录名兜底 → 职责
const DIR_PURPOSE_BY_NAME = {
  components: '可复用的展示组件，不含业务请求与路由逻辑',
  views: '路由页面组件，一个文件对应一条路由',
  pages: '路由页面组件，一个文件对应一条路由',
  router: '路由表与守卫，集中管理页面切换规则',
  stores: '状态模块，按业务域拆分',
  store: '状态模块，按业务域拆分',
  api: '请求层：实例配置与按业务域拆分的接口文件',
  modules: '按业务域拆分的接口定义',
  locales: '语言包与国际化初始化代码',
  styles: '全局样式、设计变量与样式入口',
  assets: '参与构建的静态资源',
  utils: '通用工具函数，保持无副作用、可单测',
  tests: '单元测试目录',
  unit: '工具函数与组件的单元测试',
  e2e: '端到端测试用例',
  deploy: '部署相关配置',
  workflows: 'CI 流水线定义',
  packages: 'Monorepo 内部包',
  apps: 'Monorepo 中的应用目录',
  web: 'Web 应用根目录',
};

// 目录排序权重：源码与公共资源优先，隐藏目录靠后
const DIR_WEIGHT = {
  src: 1,
  public: 2,
  tests: 3,
  e2e: 4,
  deploy: 5,
  packages: 6,
  apps: 7,
  '.github': 90,
  '.husky': 91,
};

// 文件排序权重：清单与入口优先
const FILE_WEIGHT = {
  'package.json': 1,
  'index.html': 2,
  'vite.config.ts': 3,
  'vite.config.js': 3,
  'webpack.config.cjs': 3,
  'tsconfig.json': 4,
  'tsconfig.node.json': 5,
  'README.md': 80,
};

export function dirPurpose(path) {
  const normalized = path.replace(/^\.\//, '');
  if (DIR_PURPOSE_EXACT[normalized]) return DIR_PURPOSE_EXACT[normalized];

  // Monorepo 下把 apps/web 前缀去掉再查一次，复用同一套说明
  const withoutApp = normalized.replace(/^apps\/web\//, '');
  if (DIR_PURPOSE_EXACT[withoutApp]) return DIR_PURPOSE_EXACT[withoutApp];

  const name = normalized.split('/').pop();
  return DIR_PURPOSE_BY_NAME[name] || `存放 ${name} 相关的文件`;
}

function sortNodes(a, b) {
  if (a.type !== b.type) return a.type === 'dir' ? -1 : 1;
  if (a.type === 'dir') {
    const wa = DIR_WEIGHT[a.name] ?? 50;
    const wb = DIR_WEIGHT[b.name] ?? 50;
    if (wa !== wb) return wa - wb;
  } else {
    const wa = FILE_WEIGHT[a.name] ?? 50;
    const wb = FILE_WEIGHT[b.name] ?? 50;
    if (wa !== wb) return wa - wb;
  }
  return a.name.localeCompare(b.name);
}

// 把文件节点列表构建成树
export function buildTree(nodes, projectName) {
  const root = {
    name: projectName,
    path: '',
    type: 'dir',
    purpose: '项目根目录',
    children: [],
    depth: 0,
  };

  const dirMap = new Map();
  dirMap.set('', root);

  nodes.forEach((node) => {
    const segments = node.path.split('/').filter(Boolean);
    let currentPath = '';

    segments.forEach((segment, index) => {
      const isLeaf = index === segments.length - 1;
      currentPath = currentPath ? `${currentPath}/${segment}` : segment;

      if (isLeaf) {
        const fileNode = {
          name: segment,
          path: node.path,
          type: 'file',
          purpose: node.purpose,
          lang: node.lang,
          content: node.content,
          traces: node.traces || [],
          depth: index + 1,
          children: [],
        };
        dirMap.get(currentPath.slice(0, currentPath.length - segment.length).replace(/\/$/, ''))?.children.push(fileNode);
        return;
      }

      if (!dirMap.has(currentPath)) {
        const dirNode = {
          name: segment,
          path: currentPath,
          type: 'dir',
          purpose: dirPurpose(currentPath),
          children: [],
          depth: index + 1,
        };
        dirMap.set(currentPath, dirNode);
        const parentPath = currentPath.slice(0, currentPath.length - segment.length).replace(/\/$/, '');
        dirMap.get(parentPath)?.children.push(dirNode);
      }
    });
  });

  const sortRecursive = (node) => {
    node.children.sort(sortNodes);
    node.children.forEach((child) => {
      if (child.type === 'dir') sortRecursive(child);
    });
  };
  sortRecursive(root);

  return root;
}

// 拍平目录节点，供“说明视图”按目录分组展示
export function flattenDirs(root) {
  const result = [];
  const walk = (node) => {
    if (node.type === 'dir' && node.path) {
      const files = [];
      const collect = (child) => {
        child.children.forEach((item) => {
          if (item.type === 'file') files.push(item);
          else collect(item);
        });
      };
      collect(node);
      result.push({ path: node.path, name: node.name, purpose: node.purpose, files, depth: node.depth });
    }
    node.children.forEach((child) => {
      if (child.type === 'dir') walk(child);
    });
  };
  walk(root);
  return result;
}

// 找到某个路径的节点
export function findNode(root, path) {
  if (!path) return root;
  const segments = path.split('/').filter(Boolean);
  let current = root;
  for (const segment of segments) {
    const next = current.children.find((child) => child.name === segment);
    if (!next) return null;
    current = next;
  }
  return current;
}
