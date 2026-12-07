// 合成器：选择 → 规则 → 文件树
// 这里是整个工具的核心，负责取值修正、规则执行、片段装配、溯源记录与自检。
import {
  OPTIONS,
  DEFAULT_SELECTIONS,
  getOption,
  getOptionValue,
  getAvailableValues,
  describeSelections,
} from './options.js';
import { createContext } from './context.js';
import { ALL_RULES } from './rules/index.js';
import { buildTree, flattenDirs } from './tree.js';
import { DEPS_CATALOG, CATALOG_UPDATED_AT } from '../data/deps-catalog.js';
import {
  assembleEntry,
  assembleViteConfig,
  assembleWebpackConfig,
  buildPackageJson,
} from './assemblers/config.js';
import { validateProject } from './validate.js';
import { readme } from './templates/base.js';

const FRAMEWORKS = ['vue', 'react'];

// 脚本说明，用于 README 与界面
const SCRIPT_DESCRIPTIONS = {
  dev: '启动开发服务器',
  build: '生产构建',
  preview: '本地预览构建产物',
  lint: '代码规范检查',
  format: '格式化代码',
  test: '运行单元测试',
  'test:watch': '监听模式运行单元测试',
  'test:e2e': '运行端到端测试',
  prepare: '安装 Git 钩子',
};

function labelOf(optionId, valueId) {
  const value = getOptionValue(optionId, valueId);
  return value ? value.label : valueId || '未设置';
}

// 取值修正：保证每个选项的当前值都在当前框架下可用，并满足 requires
export function resolveSelections(raw = {}) {
  const adjustments = [];
  const selections = { ...DEFAULT_SELECTIONS };

  // 框架必须最先确定，其余选项的可选范围都依赖它
  if (FRAMEWORKS.includes(raw.framework)) {
    selections.framework = raw.framework;
  } else if (raw.framework && raw.framework !== selections.framework) {
    adjustments.push({
      optionId: 'framework',
      from: raw.framework,
      to: selections.framework,
      reason: `未知框架「${raw.framework}」，已回退为「${labelOf('framework', selections.framework)}」`,
    });
  }

  OPTIONS.forEach((option) => {
    if (option.id === 'framework') return;
    if (Object.prototype.hasOwnProperty.call(raw, option.id)) {
      selections[option.id] = raw[option.id];
    }
  });

  const framework = selections.framework;

  // 把不可用的值替换为当前框架下第一个可用值
  const ensureAvailable = () => {
    OPTIONS.forEach((option) => {
      const available = getAvailableValues(option.id, framework);
      const current = selections[option.id];
      if (!available.some((value) => value.id === current)) {
        const fallback = available[0]?.id;
        if (!fallback) return;
        adjustments.push({
          optionId: option.id,
          from: current,
          to: fallback,
          reason: `「${option.label}」不支持「${labelOf(option.id, current)}」，已切换为「${labelOf(option.id, fallback)}」`,
        });
        selections[option.id] = fallback;
      }
    });
  };

  ensureAvailable();

  // requires 可能指向前面的选项，因此迭代到稳定为止
  for (let pass = 0; pass < 10; pass += 1) {
    let changed = false;
    OPTIONS.forEach((option) => {
      const value = getOptionValue(option.id, selections[option.id]);
      if (!value || !value.requires) return;
      Object.entries(value.requires).forEach(([requiredOptionId, allowedValues]) => {
        if (allowedValues.includes(selections[requiredOptionId])) return;

        const available = getAvailableValues(requiredOptionId, framework);
        const next = available.find((item) => allowedValues.includes(item.id)) || available[0];
        if (!next) return;

        adjustments.push({
          optionId: requiredOptionId,
          from: selections[requiredOptionId],
          to: next.id,
          reason: `「${option.label} · ${value.label}」要求「${getOption(requiredOptionId).label}」为 ${allowedValues
            .map((id) => labelOf(requiredOptionId, id))
            .join(' / ')}，已自动切换`,
        });
        selections[requiredOptionId] = next.id;
        changed = true;
      });
    });
    ensureAvailable();
    if (!changed) break;
  }

  return { selections, adjustments };
}

// 从片段里提取去重后的溯源记录
function fragmentTraces(fragments, action, note) {
  const seen = new Set();
  return fragments
    .filter((fragment) => {
      if (seen.has(fragment.ruleId)) return false;
      seen.add(fragment.ruleId);
      return true;
    })
    .map((fragment) => ({
      ruleId: fragment.ruleId,
      ruleLabel: fragment.ruleLabel,
      optionId: fragment.optionId,
      valueId: fragment.valueId,
      action,
      note,
    }));
}

// 稳定排序：数字小的片段先出现
function sortFragments(fragments) {
  return [...fragments].sort((a, b) => (a.order ?? 100) - (b.order ?? 100));
}

/**
 * 生成一个项目
 * @param {object} rawSelections 用户选择
 * @param {{ projectName?: string }} options
 */
export function composeProject(rawSelections = {}, options = {}) {
  const projectName = options.projectName || 'my-app';
  const { selections, adjustments } = resolveSelections(rawSelections);
  const ctx = createContext(selections, projectName);

  const nodeMap = new Map();
  const ruleLog = [];
  const deps = new Set();
  const devDeps = new Set();
  // 依赖来源：包名 → { kind, rules: Set }
  const depSources = new Map();
  const fragments = { entry: [], vite: [], webpack: [] };

  const recordDep = (name, rule, kind) => {
    if (!depSources.has(name)) depSources.set(name, { kind, rules: new Set() });
    depSources.get(name).rules.add(rule.id);
    if (kind === 'dep') deps.add(name);
    else devDeps.add(name);
  };

  const mergeNode = (rawNode, rule) => {
    const trace = {
      ruleId: rule.id,
      ruleLabel: rule.label,
      optionId: rule.optionId,
      valueId: rule.valueId,
      action: 'create',
      note: '创建文件',
    };
    const existing = nodeMap.get(rawNode.path);

    if (!existing) {
      nodeMap.set(rawNode.path, { ...rawNode, traces: [trace] });
      return;
    }

    if (rawNode.replace) {
      existing.content = rawNode.content;
      existing.purpose = rawNode.purpose || existing.purpose;
      existing.lang = rawNode.lang || existing.lang;
      existing.traces.push({ ...trace, action: 'replace', note: '按规则覆盖同名文件' });
      return;
    }

    if (existing.content === rawNode.content) {
      existing.traces.push({ ...trace, action: 'merge', note: '与已有内容一致，合并来源' });
      return;
    }

    // 未声明 replace 但内容不同：规则顺序靠后者生效，并如实记录
    existing.content = rawNode.content;
    existing.purpose = rawNode.purpose || existing.purpose;
    existing.lang = rawNode.lang || existing.lang;
    existing.traces.push({ ...trace, action: 'replace', note: '规则顺序靠后，覆盖同名文件' });
  };

  // ===== 执行规则 =====
  ALL_RULES.forEach((rule) => {
    let active = false;
    try {
      active = Boolean(rule.when(ctx));
    } catch (error) {
      active = false;
    }

    let output = { nodes: [], fragments: [], deps: [], devDeps: [] };
    if (active) {
      const applied = rule.apply(ctx) || {};
      output = {
        nodes: applied.nodes || [],
        fragments: applied.fragments || [],
        deps: applied.deps || [],
        devDeps: applied.devDeps || [],
      };

      output.deps.forEach((name) => recordDep(name, rule, 'dep'));
      output.devDeps.forEach((name) => recordDep(name, rule, 'dev'));

      output.fragments.forEach((fragment) => {
        const withRule = {
          ...fragment,
          ruleId: rule.id,
          ruleLabel: rule.label,
          optionId: rule.optionId,
          valueId: rule.valueId,
        };
        if (fragment.target === 'entry') fragments.entry.push(withRule);
        else if (fragment.target === 'vite') fragments.vite.push(withRule);
        else if (fragment.target === 'webpack') fragments.webpack.push(withRule);
      });

      output.nodes.forEach((node) => mergeNode(node, rule));
    }

    ruleLog.push({
      id: rule.id,
      label: rule.label,
      group: rule.group,
      optionId: rule.optionId,
      valueId: rule.valueId,
      active,
      reason: active ? '已启用' : inactiveReason(rule, ctx),
      nodeCount: output.nodes.length,
      deps: output.deps,
      devDeps: output.devDeps,
    });
  });

  // ===== 装配入口 =====
  const entryFragments = sortFragments(fragments.entry);
  const entryTraces = fragmentTraces(entryFragments, 'patch', '向入口注入注册代码');
  entryTraces.unshift({
    ruleId: ctx.isVue ? 'base/vue' : 'base/react',
    ruleLabel: ctx.isVue ? 'Vue 3 基础工程' : 'React 18 基础工程',
    optionId: 'framework',
    valueId: selections.framework,
    action: 'create',
    note: '生成入口骨架',
  });
  nodeMap.set(ctx.entryPath, {
    path: ctx.entryPath,
    purpose: ctx.isVue
      ? '应用入口：创建 Vue 实例，注册路由、状态、UI 与全局样式'
      : '应用入口：挂载 React 根节点，装配路由与全局样式',
    content: assembleEntry(ctx, entryFragments),
    lang: ctx.entryExt,
    traces: entryTraces,
  });

  // ===== 装配构建配置 =====
  if (ctx.isVite) {
    const viteFragments = sortFragments(fragments.vite);
    nodeMap.set(ctx.p(`vite.config.${ctx.ext}`), {
      path: ctx.p(`vite.config.${ctx.ext}`),
      purpose: '构建配置：插件、路径别名与开发代理，多个选项通过片段合成此文件',
      content: assembleViteConfig(ctx, viteFragments),
      lang: ctx.ext,
      traces: [
        {
          ruleId: 'base/vite',
          ruleLabel: 'Vite 构建',
          optionId: 'bundler',
          valueId: 'vite',
          action: 'create',
          note: '生成 Vite 配置骨架',
        },
        ...fragmentTraces(viteFragments, 'patch', '追加插件或别名'),
      ],
    });
  } else {
    const webpackFragments = sortFragments(fragments.webpack);
    nodeMap.set(ctx.p('webpack.config.cjs'), {
      path: ctx.p('webpack.config.cjs'),
      purpose: '构建配置：入口、loader、插件与开发服务器',
      content: assembleWebpackConfig(ctx, webpackFragments),
      lang: 'js',
      traces: [
        {
          ruleId: 'base/webpack',
          ruleLabel: 'Webpack 5 构建',
          optionId: 'bundler',
          valueId: 'webpack',
          action: 'create',
          note: '生成 Webpack 配置骨架',
        },
        ...fragmentTraces(webpackFragments, 'patch', '追加插件'),
      ],
    });
  }

  // ===== 装配 package.json =====
  const missingCatalog = [...new Set([...deps, ...devDeps])].filter((name) => !DEPS_CATALOG[name]);
  const packageJson = buildPackageJson(ctx, [...deps], [...devDeps], DEPS_CATALOG);
  const packageTraces = [];
  depSources.forEach((source, name) => {
    source.rules.forEach((ruleId) => {
      const rule = ALL_RULES.find((item) => item.id === ruleId);
      packageTraces.push({
        ruleId,
        ruleLabel: rule ? rule.label : ruleId,
        action: 'merge',
        note: `贡献依赖 ${name}`,
      });
    });
  });
  nodeMap.set(ctx.p('package.json'), {
    path: ctx.p('package.json'),
    purpose: '项目清单：依赖与脚本由当前选择推导，不是手写结果',
    content: `${JSON.stringify(packageJson, null, 2)}\n`,
    lang: 'json',
    traces: [
      {
        ruleId: 'assembler/package',
        ruleLabel: '依赖与脚本装配器',
        action: 'create',
        note: `合并 ${deps.size + devDeps.size} 个依赖、${Object.keys(packageJson.scripts).length} 个脚本`,
      },
      ...packageTraces,
    ],
  });

  // ===== README =====
  const stack = describeSelections(selections);
  const scriptRows = Object.entries(packageJson.scripts).map(([name]) => ({
    name,
    desc: SCRIPT_DESCRIPTIONS[name] || '自定义脚本',
  }));
  const stackLines = stack.map((item) => `${item.optionLabel}：${item.label}`);
  nodeMap.set(ctx.p('README.md'), {
    path: ctx.p('README.md'),
    purpose: '项目说明：技术栈、目录约定与常用命令，由当前选择生成',
    content: readme(ctx, stackLines, scriptRows),
    lang: 'md',
    traces: [
      {
        ruleId: 'assembler/readme',
        ruleLabel: '说明文档生成器',
        action: 'create',
        note: '根据技术栈与脚本生成 README',
      },
    ],
  });

  // ===== 汇总 =====
  const nodes = [...nodeMap.values()];
  const displayName = ctx.isMonorepo ? 'my-workspace' : projectName;
  const tree = buildTree(nodes, displayName);
  const dirs = flattenDirs(tree);

  const dependencyList = [...depSources.entries()]
    .map(([name, source]) => ({
      name,
      version: DEPS_CATALOG[name]?.version || '待补充',
      kind: source.kind,
      purpose: DEPS_CATALOG[name]?.purpose || '版本目录未收录',
      rules: [...source.rules],
    }))
    .sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'dep' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });

  const loc = nodes.reduce(
    (sum, node) => sum + String(node.content || '').split('\n').filter((line) => line.trim()).length,
    0,
  );

  const project = {
    projectName,
    displayName,
    ctx,
    selections,
    adjustments,
    nodes,
    tree,
    dirs,
    packageJson,
    deps: dependencyList,
    stack,
    ruleLog,
    missingCatalog,
    catalogUpdatedAt: CATALOG_UPDATED_AT,
    stats: {
      files: nodes.length,
      dirs: dirs.length,
      loc,
      deps: deps.size,
      devDeps: devDeps.size,
      rules: ruleLog.filter((item) => item.active).length,
    },
    generatedAt: Date.now(),
  };

  const validation = validateProject(project);
  project.checks = validation.checks;
  project.errorCount = validation.errorCount;
  project.warnCount = validation.warnCount;
  project.infoCount = validation.infoCount;

  return project;
}

// 未启用原因：区分“框架不适用”与“未选择”
function inactiveReason(rule, ctx) {
  const option = getOption(rule.optionId);
  const value = getOptionValue(rule.optionId, rule.valueId);

  if (value && value.only && value.only !== ctx.selections.framework) {
    return `仅适用于 ${value.only === 'vue' ? 'Vue' : 'React'} 项目`;
  }
  if (option && value) {
    return `未选择「${option.label} · ${value.label}」`;
  }
  return '未满足启用条件';
}
