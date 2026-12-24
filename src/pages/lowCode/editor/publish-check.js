// 发布检查：在 DSL 诊断之上补充页面内容检查，并整理成可逐项查看的清单
import { OP } from '../core/constants';
import { walk } from '../core/tree';
import { lint } from '../core/analyzer';

// 检查项分组：规则直接映射到 analyzer 的 lint 规则与本地内容规则
export const CHECK_GROUPS = Object.freeze([
  {
    key: 'expression',
    title: '表达式与动作',
    desc: '表达式能否解析、动作目标是否还在',
    rules: ['expression-syntax', 'dangling-target'],
  },
  {
    key: 'state',
    title: '状态与数据源',
    desc: '状态是否有初始值、数据源是否唯一、接口是否配了示例',
    rules: ['undefined-state', 'undefined-source', 'duplicate-source', 'http-no-sample'],
  },
  {
    key: 'event',
    title: '事件与通道',
    desc: '消息的发送方与接收方是否成对',
    rules: ['dead-channel', 'orphan-channel'],
  },
  {
    key: 'variable',
    title: '变量引用',
    desc: '表达式是否引用了作用域外的变量',
    rules: ['unknown-variable'],
  },
  {
    key: 'content',
    title: '页面内容',
    desc: '空页面、标题、组件类型、弹层入口与关闭、多页空白页、表单提交去处',
    rules: [
      'empty-page',
      'missing-title',
      'unknown-widget',
      'dialog-unopened',
      'dialog-no-close',
      'empty-page-slot',
      'form-no-submit',
    ],
  },
]);

// 内容检查的规则元信息，与 lint 的 RULES 合并使用
export const EXTRA_RULES = Object.freeze({
  'empty-page': { title: '页面为空', level: 'warning' },
  'missing-title': { title: '页面标题为空', level: 'warning' },
  'unknown-widget': { title: '组件类型未注册', level: 'error' },
  'dialog-unopened': { title: '弹层没有打开入口', level: 'warning' },
  'dialog-no-close': { title: '弹层没有关闭动作', level: 'warning' },
  'empty-page-slot': { title: '多页存在空白页', level: 'warning' },
  'form-no-submit': { title: '表单没有提交去处', level: 'warning' },
  'http-no-sample': { title: '数据源没有示例响应', level: 'warning' },
});

// 页面/多页/弹层/表单的标题：用于把提示写得能对应到具体节点
function pageKeyOf(page, index) {
  if (page && typeof page === 'object') return String(page.key || `page${index + 1}`);
  return String(page);
}

function pageTitleOf(page, index) {
  if (page && typeof page === 'object') return String(page.title || page.key || `页面 ${index + 1}`);
  return String(page || `页面 ${index + 1}`);
}

// 只看文档本身就能判断的问题，不执行页面
function collectLocalIssues(doc, registry) {
  const issues = [];
  const push = (rule, nodeId, path, message) => {
    issues.push({ rule, level: EXTRA_RULES[rule].level, fixable: false, nodeId, path, message });
  };
  // 没有注册表（例如纯文档校验）时跳过组件检查，避免整页误报
  const hasRegistry = typeof registry?.get === 'function';

  const children = Object.values(doc.slots || {}).reduce(
    (sum, list) => sum + (list?.length || 0),
    0,
  );
  if (!children) {
    push('empty-page', doc.id, 'root.slots.default', '画布还是空的，导出后只会得到一个空白页面');
  }
  if (!String(doc.props?.title || '').trim()) {
    push('missing-title', doc.id, 'root.props.title', '页面标题为空，浏览器标签页和导出文件都会缺少标题');
  }

  // 谁会被打开：任意动作里 setProps 的 target 指向该弹层且 payload.visible 为 true
  const openedDialogs = new Set();
  walk(doc, (node) => {
    for (const binding of node.events || []) {
      for (const action of binding?.actions || []) {
        if (action?.type !== OP.SET_PROPS || !action.target) continue;
        if (action.payload?.visible === true || action.payload?.visible === 'true') {
          openedDialogs.add(action.target);
        }
      }
    }
  });

  walk(doc, (node) => {
    // 组件没注册：导出后只会渲染成「未知组件」占位，属于必须拦下的错误
    if (hasRegistry && node.type && !registry.get(node.type)) {
      push(
        'unknown-widget',
        node.id,
        `${node.id}.type`,
        `组件「${node.type}」没有注册，导出后只会显示「未知组件」；确认组件库已加载，或换成已注册的组件`,
      );
    }

    if (node.type === 'LcDialog') {
      const title = node.props?.title || '未命名';
      const willShow = node.props?.visible === true || openedDialogs.has(node.id);
      if (!willShow) {
        push(
          'dialog-unopened',
          node.id,
          `${node.id}.props.visible`,
          `弹层「${title}」默认关闭，也没有动作把它打开，预览和导出里都不会出现`,
        );
      }
      const hasCloseAction = (node.events || []).some(
        (binding) => binding?.on === 'close' && (binding?.actions || []).length,
      );
      if (willShow && !hasCloseAction) {
        push(
          'dialog-no-close',
          node.id,
          `${node.id}.events`,
          `弹层「${title}」没有处理 close 事件，点关闭按钮或遮罩不会有反应；给 close 绑一个 setProps 把 visible 设为 false`,
        );
      }
    }

    if (node.type === 'LcPages') {
      const pages = Array.isArray(node.props?.pages) ? node.props.pages : [];
      pages.forEach((page, index) => {
        const key = pageKeyOf(page, index);
        if (!/^page[1-6]$/.test(key)) return;
        if ((node.slots?.[key] || []).length) return;
        push(
          'empty-page-slot',
          node.id,
          `${node.id}.slots.${key}`,
          `多页容器的「${pageTitleOf(page, index)}」还没有内容，切过去会是一片空白`,
        );
      });
    }

    if (node.type === 'LcForm') {
      const hasUrl = !!String(node.props?.submitUrl || '').trim();
      const hasSubmitAction = (node.events || []).some(
        (binding) => binding?.on === 'submit' && (binding?.actions || []).length,
      );
      if (!hasUrl && !hasSubmitAction) {
        push(
          'form-no-submit',
          node.id,
          `${node.id}.props.submitUrl`,
          '表单既没配置提交接口，也没有 submit 事件动作，点提交不会有任何反应',
        );
      }
    }

    if (node.data?.kind === 'http' && !String(node.data.sample || '').trim()) {
      push(
        'http-no-sample',
        node.id,
        `${node.id}.data.sample`,
        'HTTP 数据源还没有示例响应，字段只能手写表达式；在数据源面板点「试请求」或粘贴示例即可推断',
      );
    }
  });

  return issues;
}

/**
 * 构建发布检查结果
 * 返回 report（原始诊断）、groups（清单）、totals（汇总）与 fixable（可自动修复数）
 */
export function buildPublishCheck(doc, registry) {
  const report = lint(doc, { registry });
  const localIssues = collectLocalIssues(doc, registry);
  const issues = [...report.issues, ...localIssues];

  const groups = CHECK_GROUPS.map((group) => {
    const items = issues.filter((issue) => group.rules.includes(issue.rule));
    const errors = items.filter((issue) => issue.level === 'error').length;
    const warnings = items.length - errors;
    return {
      ...group,
      items,
      errors,
      warnings,
      status: errors ? 'error' : warnings ? 'warning' : 'pass',
    };
  });

  const totals = groups.reduce(
    (sum, group) => ({
      errors: sum.errors + group.errors,
      warnings: sum.warnings + group.warnings,
      passed: sum.passed + (group.status === 'pass' ? 1 : 0),
      total: sum.total + 1,
    }),
    { errors: 0, warnings: 0, passed: 0, total: 0 },
  );

  return {
    report,
    issues,
    groups,
    totals,
    fixable: report.counts.fixable,
  };
}
