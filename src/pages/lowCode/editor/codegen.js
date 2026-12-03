// 代码生成：把当前文档导出为可运行的 HTML（内联运行时）与 Vue 单文件组件
import { cloneDocument } from '../core/tree';
import { styleToCss } from '../core/style';

// 内联样式字符串：与画布使用同一套转换逻辑
function styleString(style) {
  const css = styleToCss(style || {});
  return Object.entries(css)
    .filter(([, value]) => value != null && value !== '')
    .map(([key, value]) => `${key.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}:${value}`)
    .join(';');
}

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function childrenOf(node) {
  const slots = node.slots || {};
  return Object.keys(slots).flatMap((name) => slots[name] || []);
}

/**
 * 清理导出数据
 * - 剔除隐藏节点与编辑器元信息
 * - 把数据源绑定转为 __binding，供导出运行时加载
 * - expr 绑定在导出时求值并固化为静态值
 */
function sanitize(doc, options = {}) {
  const { evaluate } = options;
  const copy = cloneDocument(doc);
  const walk = (node) => {
    if (node.slots) {
      for (const name of Object.keys(node.slots)) {
        node.slots[name] = (node.slots[name] || []).filter((child) => {
          const hidden = child.meta?.hidden === true;
          if (!hidden) walk(child);
          return !hidden;
        });
      }
    }
    delete node.meta;

    if (node.data) {
      const binding = node.data;
      const shared = { name: binding.name || '' };
      if (binding.kind === 'static') {
        node.__binding = { kind: 'static', ...shared, value: binding.value };
      } else if (binding.kind === 'http') {
        node.__binding = {
          kind: 'http',
          ...shared,
          url: binding.url || '',
          method: binding.method || 'GET',
        };
      } else if (binding.kind === 'expr') {
        let value = null;
        try {
          value = typeof evaluate === 'function' ? evaluate(binding.expr, {}) : null;
        } catch {
          value = null;
        }
        node.__binding = { kind: 'static', ...shared, value };
      }
      delete node.data;
    }
  };
  walk(copy);
  return copy;
}

// 生成内联运行时的基础样式
const BASE_CSS = `
body{margin:0;padding:24px;background:#eef1f5;font-family:'PingFang SC','Microsoft YaHei',system-ui,sans-serif;color:#1f2328}
#lc-root{max-width:880px;margin:0 auto}
.lc-page{box-sizing:border-box;width:100%;position:relative}
.lc-box{box-sizing:border-box;display:flex;flex-direction:column;gap:8px;position:relative}
.lc-text{display:inline-block;line-height:1.6;white-space:pre-wrap}
.lc-button{align-self:flex-start;padding:8px 16px;border:1px solid transparent;border-radius:6px;font-size:14px;line-height:1.4;cursor:pointer;background:#1677ff;color:#fff}
.lc-button:hover{opacity:.86}
.lc-data-view{box-sizing:border-box;font-family:ui-monospace,Consolas,monospace;padding:12px;background:#0f172a;color:#e2e8f0;border-radius:8px;font-size:12px;white-space:pre-wrap;word-break:break-all}
`;

/**
 * 导出运行时代码
 * 支持：静态/HTTP 数据源、sources 引用、state 读写、page/container 作用域消息、request 动作
 */
function runtimeScript(docJson) {
  return `(function () {
  var DOC = ${docJson};
  var STATE = Object.assign({}, DOC.state || {});
  var SOURCES = {};
  var STATUS = {};
  var ERRORS = {};

  function lookup(scope, path) {
    var keys = String(path || '').replace(/\\[(\\d+)\\]/g, '.$1').split('.');
    var value = scope;
    for (var i = 0; i < keys.length; i++) {
      if (!keys[i]) continue;
      if (value == null) return undefined;
      value = value[keys[i]];
    }
    return value;
  }

  // 整体是 {{ }} 时保留原始类型，否则做字符串插值
  function resolve(value, scope) {
    if (typeof value !== 'string') return value;
    var single = value.match(/^\\s*\\{\\{([\\s\\S]+?)\\}\\}\\s*$/);
    if (single) return lookup(scope, single[1].trim());
    return value.replace(/\\{\\{\\s*([\\s\\S]+?)\\s*\\}\\}/g, function (_, path) {
      var found = lookup(scope, path.trim());
      return found == null ? '' : String(found);
    });
  }

  function resolveObject(payload, scope) {
    var out = {};
    Object.keys(payload || {}).forEach(function (key) {
      out[key] = resolve(payload[key], scope);
    });
    return out;
  }

  function children(node) {
    var list = [];
    var slots = node.slots || {};
    Object.keys(slots).forEach(function (name) {
      list = list.concat(slots[name] || []);
    });
    return list;
  }

  function walk(node, fn) {
    fn(node);
    children(node).forEach(function (child) {
      walk(child, fn);
    });
  }

  function findNode(id) {
    var found = null;
    walk(DOC, function (node) {
      if (!found && node.id === id) found = node;
    });
    return found;
  }

  // 通道解析：page:<name> / container:<id>:<name>，裸名等价 page
  function parseChannel(channel) {
    var raw = String(channel || '').trim();
    if (!raw) return null;
    var container = raw.match(/^container:([^:]+):(.+)$/);
    if (container) {
      return { scope: 'container', containerId: container[1], name: container[2], full: raw };
    }
    var page = raw.match(/^page:(.+)$/);
    if (page) return { scope: 'page', containerId: '', name: page[1], full: raw };
    return { scope: 'page', containerId: '', name: raw, full: raw };
  }

  function css(style) {
    var px = {
      width: 1, height: 1, padding: 1, margin: 1, fontSize: 1, radius: 1, gap: 1,
      paddingTop: 1, paddingRight: 1, paddingBottom: 1, paddingLeft: 1,
      marginTop: 1, marginRight: 1, marginBottom: 1, marginLeft: 1
    };
    var out = {};
    Object.keys(style || {}).forEach(function (key) {
      var value = style[key];
      if (value == null || value === '') return;
      if (key === 'extraCss' || key === 'positionMode') return;
      if (px[key] && typeof value === 'number') value = value + 'px';
      out[key === 'radius' ? 'borderRadius' : key] = value;
    });
    if (style && style.positionMode === 'free') {
      out.position = 'absolute';
      out.left = typeof style.x === 'number' ? style.x + 'px' : (style.x || 0);
      out.top = typeof style.y === 'number' ? style.y + 'px' : (style.y || 0);
    }
    return out;
  }

  function el(tag, className, style, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    var applied = css(style);
    Object.keys(applied).forEach(function (key) {
      node.style[key] = applied[key];
    });
    if (text != null) node.textContent = text;
    return node;
  }

  function dataViewText(node) {
    var status = STATUS[node.id] || (node.__data != null ? 'success' : 'idle');
    if (node.__data != null) {
      var text;
      try {
        text = typeof node.__data === 'string' ? node.__data : JSON.stringify(node.__data, null, 2);
      } catch (error) {
        text = String(node.__data);
      }
      if (text.length > 2000) text = text.slice(0, 2000) + '\\n…（已截断）';
      return text;
    }
    if (status === 'loading') return '加载中…';
    if (status === 'error') return ERRORS[node.id] || '加载失败';
    return '暂无数据';
  }

  function build(node) {
    var scope = { data: node.__data || null, state: STATE, sources: SOURCES };
    var kids = children(node);

    if (node.type === 'LcPage') {
      var page = el('section', 'lc-page', node.style);
      kids.forEach(function (child) {
        var childEl = build(child);
        if (childEl) page.appendChild(childEl);
      });
      return page;
    }
    if (node.type === 'LcBox') {
      var box = el('div', 'lc-box', node.style);
      kids.forEach(function (child) {
        var childEl = build(child);
        if (childEl) box.appendChild(childEl);
      });
      return box;
    }
    if (node.type === 'LcText') {
      return el('span', 'lc-text', node.style, resolve(node.props && node.props.text, scope));
    }
    if (node.type === 'LcButton') {
      var button = el('button', 'lc-button', node.style, resolve(node.props && node.props.text, scope));
      button.addEventListener('click', function () {
        runActions(node);
      });
      return button;
    }
    if (node.type === 'LcDataView') {
      return el('div', 'lc-data-view', node.style, dataViewText(node));
    }
    return el('div', null, node.style, '未知组件：' + node.type);
  }

  var rootEl = document.getElementById('lc-root');

  function render() {
    rootEl.innerHTML = '';
    rootEl.appendChild(build(DOC));
  }

  function runActions(sourceNode, eventPayload) {
    (sourceNode.events || []).forEach(function (binding) {
      if (binding.on !== 'click') return;
      (binding.actions || []).forEach(function (action) {
        exec(action, sourceNode, eventPayload, 0);
      });
    });
  }

  function exec(op, sourceNode, eventPayload, depth) {
    if (!op || !op.type) return;
    if (depth > 8) return;
    var scope = { event: eventPayload || {}, state: STATE, sources: SOURCES };

    if (op.type === 'setProps') {
      var target = findNode(op.target || sourceNode.id);
      if (!target) return;
      target.props = Object.assign({}, target.props, resolveObject(op.payload, scope));
      render();
      return;
    }
    if (op.type === 'setState') {
      Object.assign(STATE, resolveObject(op.payload, scope));
      render();
      return;
    }
    if (op.type === 'emit') {
      if (!op.payload || !op.payload.channel) return;
      emitChannel(op.payload.channel, { from: sourceNode.id, value: resolve(op.payload.value, scope) }, depth);
      return;
    }
    if (op.type === 'navigate') {
      var to = resolve(op.payload && op.payload.to, scope);
      if (to) window.location.href = to;
      return;
    }
    if (op.type === 'request') {
      var url = resolve(op.payload && op.payload.url, scope);
      if (!url) return;
      fetch(url, { method: (op.payload && op.payload.method) || 'GET' })
        .then(function (response) {
          if (!response.ok) throw new Error('HTTP ' + response.status);
          return response.json();
        })
        .then(function (data) {
          if (op.payload && op.payload.channel) {
            emitChannel(op.payload.channel, { from: sourceNode.id, value: data }, depth);
          }
        })
        .catch(function (error) {
          console.warn('[lc] request 失败', error);
        });
    }
  }

  function emitChannel(channel, detail, depth) {
    var info = parseChannel(channel);
    if (!info) return;
    var keys = info.scope === 'container' ? [info.full] : [info.name, 'page:' + info.name];
    var wanted = keys.map(function (key) {
      return 'message:' + key;
    });

    var roots = [DOC];
    if (info.scope === 'container') {
      var container = findNode(info.containerId);
      if (!container) {
        console.warn('[lc] 消息容器不存在', info.containerId);
        return;
      }
      roots = [container];
    }

    var targets = [];
    roots.forEach(function (rootNode) {
      walk(rootNode, function (node) {
        (node.events || []).forEach(function (binding) {
          if (wanted.indexOf(binding.on) >= 0) targets.push({ node: node, binding: binding });
        });
      });
    });

    targets.forEach(function (item) {
      (item.binding.actions || []).forEach(function (action) {
        exec(action, item.node, detail, (depth || 0) + 1);
      });
    });
  }

  // 启动时加载数据源；HTTP 结果同时写入 sources 与节点自身
  function loadSources() {
    walk(DOC, function (node) {
      var binding = node.__binding;
      if (!binding) return;
      if (binding.kind === 'static') {
        node.__data = binding.value;
        if (binding.name) SOURCES[binding.name] = binding.value;
        return;
      }
      if (binding.kind === 'http' && binding.url) {
        STATUS[node.id] = 'loading';
        fetch(binding.url, { method: binding.method || 'GET' })
          .then(function (response) {
            if (!response.ok) throw new Error('HTTP ' + response.status);
            return response.json();
          })
          .then(function (data) {
            node.__data = data;
            STATUS[node.id] = 'success';
            if (binding.name) SOURCES[binding.name] = data;
            render();
          })
          .catch(function (error) {
            STATUS[node.id] = 'error';
            ERRORS[node.id] = (error && error.message) || '请求失败';
            render();
          });
      }
    });
  }

  render();
  loadSources();
})();`;
}

/**
 * 生成完全自包含的可运行 HTML
 * options: { title, evaluate }，evaluate 用于把 expr 数据源固化为静态值
 */
export function generateRunnableHtml(doc, { title = '低代码页面', evaluate } = {}) {
  const data = JSON.stringify(sanitize(doc, { evaluate }));
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(title)}</title>
<style>${BASE_CSS}</style>
</head>
<body>
<div id="lc-root"></div>
<script>
${runtimeScript(data)}
</script>
</body>
</html>`;
}

// 递归生成静态 Vue 模板
function buildTemplate(node, depth = 1) {
  const pad = '  '.repeat(depth);
  const children = childrenOf(node);
  const childHtml = children
    .map((child) => buildTemplate(child, depth + 1))
    .filter(Boolean)
    .join('\n');
  const style = styleString(node.style);
  const styleAttr = style ? ` style="${escapeHtml(style)}"` : '';

  if (node.type === 'LcPage' || node.type === 'LcBox') {
    const tag = node.type === 'LcPage' ? 'section' : 'div';
    const cls = node.type === 'LcPage' ? 'lc-page' : 'lc-box';
    return `${pad}<${tag} class="${cls}"${styleAttr}>\n${childHtml}\n${pad}</${tag}>`;
  }
  if (node.type === 'LcText') {
    return `${pad}<span class="lc-text"${styleAttr}>${escapeHtml(node.props?.text)}</span>`;
  }
  if (node.type === 'LcButton') {
    return `${pad}<button class="lc-button"${styleAttr}>${escapeHtml(node.props?.text)}</button>`;
  }
  if (node.type === 'LcDataView') {
    return `${pad}<div class="lc-data-view"${styleAttr}>${escapeHtml(
      node.props?.title || '数据视图',
    )}</div>`;
  }
  return `${pad}<div${styleAttr}>未知组件：${escapeHtml(node.type)}</div>`;
}

/**
 * 生成 Vue 单文件组件（静态模板版，可直接放进 Vue 项目）
 */
export function generateVueSFC(doc) {
  const clean = sanitize(doc);
  return `<template>
${buildTemplate(clean)}
</template>

<script setup>
// 由低代码工作台导出：静态模板，样式已内联
</script>

<style scoped>
.lc-page { box-sizing: border-box; width: 100%; position: relative; }
.lc-box { box-sizing: border-box; display: flex; flex-direction: column; gap: 8px; position: relative; }
.lc-text { display: inline-block; line-height: 1.6; white-space: pre-wrap; }
.lc-button { align-self: flex-start; padding: 8px 16px; border: 1px solid transparent; border-radius: 6px; font-size: 14px; cursor: pointer; background: #1677ff; color: #fff; }
.lc-data-view { box-sizing: border-box; padding: 12px; background: #0f172a; color: #e2e8f0; border-radius: 8px; font-size: 12px; }
</style>
`;
}

// 下载文本文件
export function downloadText(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// 生成并返回可运行 HTML 的 Blob 地址，便于新窗口直接运行
export function createRunnableUrl(doc, options) {
  const html = generateRunnableHtml(doc, options);
  return URL.createObjectURL(new Blob([html], { type: 'text/html;charset=utf-8' }));
}
