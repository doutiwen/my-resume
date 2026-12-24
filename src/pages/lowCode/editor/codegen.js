// 代码生成：把当前文档导出为可运行的 HTML（内联运行时）与 Vue 单文件组件
import { cloneDocument } from '../core/tree';
import { styleToCss } from '../core/style';
// 以 raw 方式引入表达式内核，导出页内联同一套解析器，保证导出与编辑器行为一致
import exprRaw from '../core/expression.js?raw';

// 去掉 ESM 导出关键字后即可直接内联到导出的 IIFE 中
const EXPRESSION_RUNTIME = String(exprRaw).replace(/^export\s+/gm, '');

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

function childrenOfSlot(node, slotName) {
  return (node.slots && node.slots[slotName]) || [];
}

// 查询参数与请求头为空时不写进导出包
function hasEntries(value) {
  return !!value && typeof value === 'object' && Object.keys(value).length > 0;
}

function normalizePages(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((page, index) => {
      if (page && typeof page === 'object') {
        return {
          key: String(page.key || `page${index + 1}`),
          title: String(page.title || page.key || `页面 ${index + 1}`),
        };
      }
      return { key: String(page), title: String(page) };
    })
    .filter((page) => /^page[1-6]$/.test(page.key));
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
          pick: binding.pick || '',
          // 只带真正配置过的查询参数与请求头，空对象不进导出包
          params: hasEntries(binding.params) ? binding.params : null,
          headers: hasEntries(binding.headers) ? binding.headers : null,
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

// 导出页容器宽度：跟随文档根节点的宽度，宽看板不会被固定值裁掉
// 未设置宽度时用 880px 兜底，字符串（100% / 60vw）原样透传
function rootWidthCss(doc) {
  const raw = doc?.style?.width;
  if (raw == null || raw === '') return '880px';
  const text = String(raw).trim();
  if (!text) return '880px';
  return /^\d+(\.\d+)?$/.test(text) ? `${text}px` : text;
}

// 生成内联运行时的基础样式
function baseCss(rootWidth) {
  return `
body{margin:0;padding:24px;background:#eef1f5;overflow-x:auto;font-family:'PingFang SC','Microsoft YaHei',system-ui,sans-serif;color:#1f2328}
#lc-root{width:${rootWidth};margin:0 auto}
.lc-page{box-sizing:border-box;width:100%;position:relative}
.lc-box{box-sizing:border-box;display:flex;flex-direction:column;gap:8px;position:relative}
.lc-if{box-sizing:border-box;display:flex;flex-direction:column;gap:8px;position:relative}
.lc-pages{box-sizing:border-box;display:flex;flex-direction:column;gap:16px}
.lc-pages-nav{display:flex;flex-wrap:wrap;gap:6px;padding-bottom:10px;border-bottom:1px solid rgba(31,35,40,.12)}
.lc-pages-tab{padding:6px 14px;border:1px solid #d0d7de;border-radius:999px;background:#fff;color:#57606a;font-size:13px;cursor:pointer}
.lc-pages-tab.is-active{border-color:#1677ff;background:#1677ff;color:#fff}
.lc-pages-body{display:flex;flex-direction:column;gap:12px}
.lc-pages-empty{padding:24px;border:1px dashed #d0d7de;border-radius:8px;color:#8c959f;font-size:13px;text-align:center}
.lc-dialog-mask{position:fixed;inset:0;z-index:1200;display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;background:rgba(15,23,42,.45)}
.lc-dialog-panel{position:relative;max-width:100%;max-height:82vh;overflow:auto;box-sizing:border-box;background:#fff;box-shadow:0 18px 48px rgba(15,23,42,.24)}
.lc-dialog-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px}
.lc-dialog-title{font-size:16px;font-weight:600}
.lc-dialog-close{flex:none;width:24px;height:24px;padding:0;border:none;border-radius:4px;background:transparent;color:#8c959f;font-size:20px;line-height:1;cursor:pointer}
.lc-dialog-close:hover{background:#f2f4f7;color:#1f2328}
.lc-dialog-body{display:flex;flex-direction:column;gap:10px}
.lc-form{box-sizing:border-box;display:flex;flex-direction:column;gap:16px}
.lc-form-body{display:flex;flex-direction:column;gap:14px}
.lc-form-item{display:flex;flex-direction:column;gap:6px}
.lc-form-item-label{font-size:13px;color:inherit}
.lc-form-input{box-sizing:border-box;width:100%;padding:6px 8px;border:1px solid rgba(31,35,40,.22);border-radius:4px;background:transparent;color:inherit;font-size:13px;line-height:1.4}
.lc-form-switch{display:inline-flex;align-items:center;gap:6px;font-size:13px}
.lc-form-item-error{font-size:12px;color:#cf1322}
.lc-form-status{margin:0;padding:8px 10px;border-radius:6px;font-size:13px}
.lc-form-status.is-success{background:#f2fbf5;color:#1a7f37}
.lc-form-status.is-error{background:#fff5f4;color:#cf1322}
.lc-form-footer{display:flex}
.lc-form-submit:disabled{opacity:.6;cursor:not-allowed}
.lc-text{display:inline-block;line-height:1.6;white-space:pre-wrap}
.lc-button{align-self:flex-start;padding:8px 16px;border:1px solid transparent;border-radius:6px;font-size:14px;line-height:1.4;cursor:pointer;background:#1677ff;color:#fff}
.lc-button:hover{opacity:.86}
.lc-data-view{box-sizing:border-box;font-family:ui-monospace,Consolas,monospace;padding:12px;background:#0f172a;color:#e2e8f0;border-radius:8px;font-size:12px;white-space:pre-wrap;word-break:break-all}
.lc-data-table{box-sizing:border-box;display:flex;flex-direction:column;gap:8px;overflow:hidden;background:#fff}
.lc-data-table__scroll{overflow:auto}
.lc-data-table table{width:100%;border-collapse:collapse;color:inherit;font-size:13px}
.lc-data-table th,.lc-data-table td{padding:8px 10px;text-align:left;border-color:transparent}
.lc-data-table th{font-weight:600;background:rgba(31,35,40,.06)}
.lc-data-table.is-bordered th,.lc-data-table.is-bordered td{border:1px solid rgba(31,35,40,.16)}
.lc-data-table.is-compact th,.lc-data-table.is-compact td{padding:4px 8px}
.lc-data-table.is-zebra tbody tr:nth-child(even){background:rgba(31,35,40,.04)}
.lc-data-table tbody tr{cursor:pointer}
.lc-data-table tbody tr:hover{background:rgba(31,35,40,.08)}
.lc-data-table__empty{text-align:center;opacity:.55;cursor:default}
.lc-data-table__pager{display:flex;align-items:center;gap:4px;font-size:12px}
.lc-data-table__pager button{min-width:24px;padding:2px 6px;border:1px solid rgba(31,35,40,.2);border-radius:4px;background:transparent;color:inherit;font-size:12px;cursor:pointer}
.lc-data-table__pager button:disabled{opacity:.4;cursor:not-allowed}
.lc-data-table__pager button.is-active{border-color:#1677ff;background:#1677ff;color:#fff}
.lc-data-table__total{margin-left:auto;opacity:.6}
.lc-chart{box-sizing:border-box;display:flex;flex-direction:column;gap:6px;overflow:hidden;background:#fff}
.lc-chart__svg{flex:1;width:100%;min-height:0}
.lc-chart__empty{flex:1;display:flex;align-items:center;justify-content:center;font-size:12px;opacity:.55}
.lc-chart__shape{cursor:pointer}
.lc-chart__line{fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.lc-chart__grid line{stroke:#e5e7eb;stroke-width:1;stroke-dasharray:3 3}
.lc-chart__grid text{fill:#9ca3af;font-size:8px}
.lc-chart__axis{stroke:#e5e7eb;stroke-width:1}
.lc-chart__tick{fill:#9ca3af;font-size:8px}
.lc-chart__value{fill:#6b7280;font-size:8px}
.lc-chart__slice-text{fill:#fff;font-size:9px;pointer-events:none}
.lc-chart__legend{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:11px;opacity:.8}
.lc-chart__legend-item{display:inline-flex;align-items:center;gap:4px}
.lc-chart__legend-item i{width:8px;height:8px;border-radius:2px}
.lc-json-view{box-sizing:border-box;display:flex;flex-direction:column;gap:6px;overflow:auto;font-family:ui-monospace,Consolas,monospace;font-size:12px}
.lc-json-view.is-light{background:#f6f8fa;color:#24292f}
.lc-json-view.is-dark{background:#0f172a;color:#e2e8f0}
.lc-json-view.is-light{--json-key:#0550ae;--json-string:#1a7f37;--json-number:#b35900;--json-boolean:#8250df;--json-muted:#6e7781}
.lc-json-view.is-dark{--json-key:#7dd3fc;--json-string:#86efac;--json-number:#fbbf24;--json-boolean:#c4b5fd;--json-muted:#94a3b8}
.lc-json-view__head{display:flex;align-items:center;justify-content:space-between;font-size:11px;opacity:.75}
.lc-json-view__copy{padding:1px 8px;border:1px solid currentColor;border-radius:999px;background:transparent;color:inherit;font-size:11px;cursor:pointer;opacity:.7}
.lc-json-view__empty{padding:8px 0;font-size:12px;opacity:.55}
.lc-json-view__body{display:flex;flex-direction:column}
.lc-json-view__row{display:flex;align-items:baseline;gap:2px;line-height:1.7;white-space:pre-wrap;word-break:break-all}
.lc-json-view__toggle{width:13px;flex:none;padding:0;border:none;background:transparent;color:inherit;font-size:10px;line-height:1;cursor:pointer;opacity:.7}
.lc-json-view__toggle.is-placeholder{cursor:default}
.lc-json-view__key{color:var(--json-key)}
.lc-json-view__colon{margin-right:4px;opacity:.5}
.lc-json-view__value.is-string{color:var(--json-string)}
.lc-json-view__value.is-number{color:var(--json-number)}
.lc-json-view__value.is-boolean{color:var(--json-boolean)}
.lc-json-view__value.is-null,.lc-json-view__value.is-undefined{color:var(--json-muted)}
.lc-tabs{box-sizing:border-box;display:flex;flex-direction:column;overflow:hidden;background:#fff}
.lc-tabs__nav{display:flex;flex-wrap:wrap;gap:4px;border-bottom:1px solid rgba(31,35,40,.12)}
.lc-tabs__tab{padding:7px 12px;border:none;border-bottom:2px solid transparent;background:transparent;color:inherit;font-size:13px;line-height:1.4;cursor:pointer;opacity:.7}
.lc-tabs__tab:hover{opacity:1}
.lc-tabs__tab.is-active{border-bottom-color:#1677ff;color:#1677ff;opacity:1}
.lc-tabs__body{flex:1;min-height:0;padding:12px 2px 2px}
.lc-tabs__empty{padding:16px 0;text-align:center;font-size:12px;opacity:.55}
.lc-tabs.is-card .lc-tabs__nav{gap:2px;padding:0 0 0 2px}
.lc-tabs.is-card .lc-tabs__tab{border:1px solid rgba(31,35,40,.16);border-bottom:none;border-radius:6px 6px 0 0;background:rgba(31,35,40,.04)}
.lc-tabs.is-card .lc-tabs__tab.is-active{background:transparent;border-bottom:1px solid transparent}
.lc-image{box-sizing:border-box;display:block;margin:0;overflow:hidden;min-height:80px}
.lc-image__img{display:block;width:100%;height:100%}
.lc-image__placeholder{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;width:100%;height:100%;min-height:80px;color:#8c959f}
.lc-image__icon{font-size:22px;line-height:1}
.lc-image__text{font-size:12px}
.lc-realtime-line{box-sizing:border-box;display:flex;flex-direction:column;gap:6px;overflow:hidden}
.lc-realtime-line__head{display:flex;align-items:baseline;justify-content:space-between;font-size:12px;opacity:.85}
.lc-realtime-line__label{font-size:11px;opacity:.7}
.lc-realtime-line__current{font-family:ui-monospace,Consolas,monospace;font-size:16px;font-weight:600}
.lc-realtime-line__svg{flex:1;width:100%;min-height:0}
.lc-realtime-line__line{fill:none;stroke:#38bdf8;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.lc-realtime-line__area{fill:#38bdf8;opacity:.12}
.lc-realtime-line__dot{fill:#38bdf8}
.lc-realtime-line__empty{flex:1;display:flex;align-items:center;justify-content:center;font-size:12px;opacity:.55}
`;
}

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
  // 表单输入值：整页重绘会重建 DOM，靠它把用户填到一半的内容还回去
  var FORM_VALUES = {};

  // 内联表达式内核：算术、函数调用、路径取值与编辑器完全一致
${EXPRESSION_RUNTIME}
  // 整体是 {{ }} 时保留原始类型，否则做字符串插值
  function resolve(value, scope) {
    return resolveTemplate(value, scope);
  }

  function resolveObject(payload, scope) {
    var out = {};
    Object.keys(payload || {}).forEach(function (key) {
      out[key] = resolve(payload[key], scope);
    });
    return out;
  }

  // 作用域合并：后者覆盖前者，用于叠加循环的 item/index
  function mergeScope(base, extra) {
    var out = {};
    Object.keys(base || {}).forEach(function (key) {
      out[key] = base[key];
    });
    Object.keys(extra || {}).forEach(function (key) {
      out[key] = extra[key];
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

  function normalizePages(raw) {
    if (!Array.isArray(raw)) return [];
    var list = [];
    raw.forEach(function (page, index) {
      var key = page && typeof page === 'object'
        ? String(page.key || ('page' + (index + 1)))
        : String(page);
      if (!/^page[1-6]$/.test(key)) return;
      var title = page && typeof page === 'object'
        ? String(page.title || page.key || ('页面 ' + (index + 1)))
        : String(page);
      list.push({ key: key, title: title });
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

  // 取值路径：data.list[0] 这类写法裁剪到真正关心的子树，与编辑器一致
  function pickPath(data, path) {
    var raw = String(path || '').trim();
    if (!raw) return data;
    var segments = raw.replace(/\\[(\\d+)\\]/g, '.$1').split('.').filter(Boolean);
    var current = data;
    for (var index = 0; index < segments.length; index += 1) {
      if (current == null) return undefined;
      current = current[segments[index]];
    }
    return current;
  }

  // 查询参数：与编辑器共用"拼到已有 query 后面"的规则
  function applyQuery(url, params) {
    var target = String(url || '');
    if (!params || typeof params !== 'object') return target;
    var query = new URLSearchParams(params).toString();
    if (!query) return target;
    return target + (target.indexOf('?') >= 0 ? '&' : '?') + query;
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

  // ---------- 表单：字段渲染、校验与接口提交 ----------
  function formItemControl(item) {
    var props = item.props || {};
    var control = props.control || 'input';
    var name = String(props.name || 'field');
    var placeholder = String(props.placeholder || '');
    var input;

    if (control === 'select') {
      input = document.createElement('select');
      input.className = 'lc-form-input';
      input.setAttribute('data-field', name);
      var blank = document.createElement('option');
      blank.value = '';
      blank.textContent = placeholder || '请选择';
      input.appendChild(blank);
      (Array.isArray(props.options) ? props.options : []).forEach(function (option) {
        var opt = document.createElement('option');
        if (option && typeof option === 'object') {
          opt.value = String(option.value != null ? option.value : '');
          opt.textContent = String(option.label != null ? option.label : opt.value);
        } else {
          opt.value = String(option);
          opt.textContent = String(option);
        }
        input.appendChild(opt);
      });
      return input;
    }

    if (control === 'switch') {
      var wrap = document.createElement('span');
      wrap.className = 'lc-form-switch';
      input = document.createElement('input');
      input.type = 'checkbox';
      input.setAttribute('data-field', name);
      wrap.appendChild(input);
      var text = document.createElement('span');
      text.textContent = '开';
      wrap.appendChild(text);
      return wrap;
    }

    input = document.createElement('input');
    input.className = 'lc-form-input';
    input.type = control === 'number' ? 'number' : 'text';
    input.placeholder = placeholder;
    input.setAttribute('data-field', name);
    return input;
  }

  function buildFormItem(item) {
    var props = item.props || {};
    var wrap = el('label', 'lc-form-item', item.style);
    var label = el(
      'span',
      'lc-form-item-label',
      null,
      (props.required ? '* ' : '') + String(props.label || '')
    );
    wrap.appendChild(label);

    var control = formItemControl(item);
    control.setAttribute('data-required', props.required ? '1' : '');
    control.setAttribute('data-min-length', String(props.minLength || 0));
    control.setAttribute('data-pattern', String(props.pattern || ''));
    wrap.appendChild(control);

    var error = el('span', 'lc-form-item-error', null, '');
    error.style.display = 'none';
    wrap.appendChild(error);
    return wrap;
  }

  function validateForm(formEl) {
    var ok = true;
    var fields = formEl.querySelectorAll('[data-field]');
    for (var index = 0; index < fields.length; index += 1) {
      var field = fields[index];
      var itemEl = field.closest('.lc-form-item');
      var errorEl = itemEl ? itemEl.querySelector('.lc-form-item-error') : null;
      var required = field.getAttribute('data-required') === '1';
      var value = field.type === 'checkbox' ? field.checked : field.value;
      var empty = field.type === 'checkbox' ? value !== true : String(value).trim() === '';
      var message = '';

      if (required && empty) {
        message = '此项为必填';
      } else if (!empty) {
        var min = Number(field.getAttribute('data-min-length') || 0);
        if (min > 0 && String(value).length < min) {
          message = '至少输入 ' + min + ' 个字符';
        } else {
          var pattern = field.getAttribute('data-pattern') || '';
          if (pattern) {
            try {
              if (!new RegExp(pattern).test(String(value))) message = '格式不正确';
            } catch (error) {
              // 非法正则忽略，不阻断提交
            }
          }
        }
      }

      if (errorEl) {
        errorEl.textContent = message;
        errorEl.style.display = message ? '' : 'none';
      }
      if (message) ok = false;
    }
    return ok;
  }

  function formValues(formEl) {
    var values = {};
    var fields = formEl.querySelectorAll('[data-field]');
    for (var index = 0; index < fields.length; index += 1) {
      var field = fields[index];
      var name = field.getAttribute('data-field');
      if (!name) continue;
      if (field.type === 'checkbox') values[name] = field.checked;
      else if (field.type === 'number') values[name] = field.value === '' ? '' : Number(field.value);
      else values[name] = field.value;
    }
    return values;
  }

  // 重绘前把每个表单的输入按节点 id 存下来
  function captureFormValues() {
    var forms = rootEl.querySelectorAll('.lc-form[data-node-id]');
    for (var index = 0; index < forms.length; index += 1) {
      var form = forms[index];
      FORM_VALUES[form.getAttribute('data-node-id')] = formValues(form);
    }
  }

  // 重绘后按字段名回填，没记录过的表单保持默认空值
  function restoreFormValues() {
    var forms = rootEl.querySelectorAll('.lc-form[data-node-id]');
    for (var index = 0; index < forms.length; index += 1) {
      var form = forms[index];
      var values = FORM_VALUES[form.getAttribute('data-node-id')];
      if (!values) continue;
      var fields = form.querySelectorAll('[data-field]');
      for (var cursor = 0; cursor < fields.length; cursor += 1) {
        var field = fields[cursor];
        var name = field.getAttribute('data-field');
        if (!name || !Object.prototype.hasOwnProperty.call(values, name)) continue;
        if (field.type === 'checkbox') field.checked = values[name] === true;
        else field.value = values[name];
      }
    }
  }

  function submitForm(node, formEl) {
    if (!validateForm(formEl)) return;
    var values = formValues(formEl);
    var props = node.props || {};
    var rawUrl = resolve(String(props.submitUrl || '').trim(), { state: STATE, sources: SOURCES });

    // 未配置接口时交给事件动作处理
    if (!rawUrl) {
      runEvent(node, 'submit', { values: values });
      return;
    }

    var submitBtn = formEl.querySelector('.lc-form-submit');
    var statusEl = formEl.querySelector('.lc-form-status');
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = '提交中…';
    }
    if (statusEl) {
      statusEl.textContent = '';
      statusEl.className = 'lc-form-status';
      statusEl.style.display = 'none';
    }

    var url = rawUrl;
    var method = props.method === 'GET' ? 'GET' : 'POST';
    var options = { method: method };
    // 请求头与数据源同一套规则：值允许 {{ }} 插值，GET 也能带鉴权头
    var headers = resolveObject(props.headers, { state: STATE, sources: SOURCES });
    if (method === 'GET') {
      var query = new URLSearchParams(values).toString();
      url += (url.indexOf('?') >= 0 ? '&' : '?') + query;
      if (Object.keys(headers).length) options.headers = headers;
    } else {
      options.headers = Object.assign({ 'Content-Type': 'application/json' }, headers);
      options.body = JSON.stringify(values);
    }

    fetch(url, options)
      .then(function (response) {
        if (!response.ok) throw new Error('提交失败 HTTP ' + response.status);
        return response.text();
      })
      .then(function () {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = String(props.submitText || '提交');
        }
        if (statusEl) {
          statusEl.textContent = String(props.successText || '提交成功，我们会尽快联系你');
          statusEl.className = 'lc-form-status is-success';
          statusEl.style.display = '';
        }
      })
      .catch(function (error) {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = String(props.submitText || '提交');
        }
        if (statusEl) {
          statusEl.textContent = (error && error.message) || '提交失败，请稍后重试';
          statusEl.className = 'lc-form-status is-error';
          statusEl.style.display = '';
        }
      });
  }

  function runEvent(node, eventName, payload) {
    // 事件载荷与编辑器保持一致：只展开对象，字符串等原样忽略
    var detail = { name: eventName };
    if (payload && typeof payload === 'object') {
      Object.keys(payload).forEach(function (key) {
        detail[key] = payload[key];
      });
    }
    (node.events || []).forEach(function (binding) {
      if (binding.on !== eventName) return;
      (binding.actions || []).forEach(function (action) {
        exec(action, node, detail, 0, null);
      });
    });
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

  // ---------- 展示组件：表格 / 图表 / JSON 视图 / 标签页 ----------
  // 这三个交互状态都按节点 id 存放：整页重绘后仍能保持用户当前的选择
  var PAGER = {};
  var TAB_STATE = {};
  var FOLDED = {};

  var CHART_W = 320;
  var CHART_H = 180;
  var CHART_VIEW = { x: 34, y: 14, w: 320 - 34 - 14, h: 180 - 14 - 24 };
  var CHART_PALETTE = [
    '#3b82f6', '#10b981', '#f59e0b', '#ef4444',
    '#8b5cf6', '#06b6d4', '#ec4899', '#84cc16'
  ];
  var SVG_NS = 'http://www.w3.org/2000/svg';

  function svgEl(tag, attrs, className) {
    var node = document.createElementNS(SVG_NS, tag);
    if (className) node.setAttribute('class', className);
    Object.keys(attrs || {}).forEach(function (key) {
      node.setAttribute(key, String(attrs[key]));
    });
    return node;
  }

  // 表格列：过滤空字段，补齐列名，对齐只认三个合法值
  function columnsOf(node) {
    var raw = node.props && node.props.columns;
    if (!Array.isArray(raw)) return [];
    var list = [];
    raw.forEach(function (col) {
      if (!col || col.key == null || col.key === '') return;
      list.push({
        key: String(col.key),
        title: col.title != null && col.title !== '' ? String(col.title) : String(col.key),
        width: col.width,
        align: ['left', 'center', 'right'].indexOf(col.align) >= 0 ? col.align : ''
      });
    });
    return list;
  }

  function applyColStyle(cell, col) {
    if (col.width != null && col.width !== '') {
      cell.style.width = typeof col.width === 'number' ? col.width + 'px' : col.width;
    }
    if (col.align) cell.style.textAlign = col.align;
  }

  // 单元格取值：支持 a.b 与 a[0].b，字符串里的 {{ }} 按当前行作用域求值
  function cellText(row, key, scope) {
    var value = pickPath(row, key);
    if (typeof value === 'string') value = resolve(value, mergeScope(scope, { row: row }));
    if (value == null || value === '') return '-';
    if (typeof value === 'object') {
      try {
        return JSON.stringify(value);
      } catch (error) {
        return '-';
      }
    }
    return String(value);
  }

  function buildDataTable(node, scope) {
    var props = node.props || {};
    var columns = columnsOf(node);
    var rows = Array.isArray(node.__data) ? node.__data : [];
    var className = 'lc-data-table';
    if (props.bordered !== false) className += ' is-bordered';
    if (props.compact === true) className += ' is-compact';
    if (props.zebra !== false) className += ' is-zebra';

    var wrap = el('div', className, node.style);
    var scroll = el('div', 'lc-data-table__scroll', null, null);
    var table = document.createElement('table');

    var thead = document.createElement('thead');
    var headRow = document.createElement('tr');
    columns.forEach(function (col) {
      var th = el('th', null, null, col.title);
      applyColStyle(th, col);
      headRow.appendChild(th);
    });
    thead.appendChild(headRow);
    table.appendChild(thead);

    // 分页：页码收敛在有效区间内，避免数据变少后停在空页
    var pageSize = Number(props.pageSize);
    var paged = Number.isFinite(pageSize) && pageSize > 0 ? Math.floor(pageSize) : 0;
    var totalPages = paged ? Math.max(1, Math.ceil(rows.length / paged)) : 1;
    var current = PAGER[node.id] || 1;
    if (current > totalPages) current = totalPages;
    if (current < 1) current = 1;
    PAGER[node.id] = current;
    var start = paged ? (current - 1) * paged : 0;
    var visible = paged ? rows.slice(start, start + paged) : rows;

    var tbody = document.createElement('tbody');
    if (!columns.length) {
      var noCol = document.createElement('tr');
      noCol.appendChild(el('td', 'lc-data-table__empty', null, '暂无列配置'));
      tbody.appendChild(noCol);
    } else if (!visible.length) {
      var noRow = document.createElement('tr');
      var noCell = el('td', 'lc-data-table__empty', null, '暂无数据');
      noCell.colSpan = columns.length;
      noRow.appendChild(noCell);
      tbody.appendChild(noRow);
    } else {
      visible.forEach(function (row) {
        var tr = document.createElement('tr');
        columns.forEach(function (col) {
          var td = el('td', null, null, cellText(row, col.key, scope));
          applyColStyle(td, col);
          tr.appendChild(td);
        });
        tr.addEventListener('click', function () {
          runEvent(node, 'row-click', row);
        });
        tbody.appendChild(tr);
      });
    }
    table.appendChild(tbody);
    scroll.appendChild(table);
    wrap.appendChild(scroll);

    if (paged) {
      var pager = el('div', 'lc-data-table__pager', null, null);
      var pageButton = function (text, page, disabled, active) {
        var btn = el('button', active ? 'is-active' : null, null, text);
        btn.type = 'button';
        btn.disabled = !!disabled;
        btn.addEventListener('click', function () {
          PAGER[node.id] = page;
          render();
        });
        pager.appendChild(btn);
      };
      pageButton('上一页', Math.max(1, current - 1), current <= 1, false);
      // 页码最多展示 7 个，围绕当前页滑动
      var from = 1;
      var to = totalPages;
      if (totalPages > 7) {
        from = Math.max(1, current - 3);
        to = Math.min(totalPages, from + 6);
        from = Math.max(1, to - 6);
      }
      for (var page = from; page <= to; page += 1) {
        pageButton(String(page), page, false, page === current);
      }
      pageButton('下一页', Math.min(totalPages, current + 1), current >= totalPages, false);
      pager.appendChild(el('span', 'lc-data-table__total', null, '共 ' + rows.length + ' 条'));
      wrap.appendChild(pager);
    }
    return wrap;
  }

  function chartValue(value) {
    var number = Number(value);
    if (!Number.isFinite(number)) return '-';
    return Number.isInteger(number) ? String(number) : String(Math.round(number * 100) / 100);
  }

  function chartSeries(node) {
    var list = Array.isArray(node.__data) ? node.__data : [];
    return list.map(function (item, index) {
      if (item && typeof item === 'object') {
        var value = Number(item.value);
        var label = item.label != null ? item.label : (item.name != null ? item.name : index + 1);
        return { label: String(label), value: Number.isFinite(value) ? value : 0 };
      }
      var number = Number(item);
      return { label: String(index + 1), value: Number.isFinite(number) ? number : 0 };
    });
  }

  // 图表：与编辑器同一套固定坐标系与几何算法，导出后外观一致
  function buildChart(node) {
    var props = node.props || {};
    var type = ['line', 'bar', 'pie'].indexOf(props.chartType) >= 0 ? props.chartType : 'bar';
    var palette = Array.isArray(props.palette)
      ? props.palette.filter(function (item) { return typeof item === 'string' && item; })
      : [];
    if (!palette.length) palette = CHART_PALETTE;
    var series = chartSeries(node);
    var total = series.reduce(function (sum, item) { return sum + Math.max(item.value, 0); }, 0);
    var wrap = el('div', 'lc-chart', node.style);

    if (!series.length || (type === 'pie' && total <= 0)) {
      wrap.appendChild(el('div', 'lc-chart__empty', null, '暂无数据'));
      return wrap;
    }

    var svg = svgEl(
      'svg',
      { viewBox: '0 0 ' + CHART_W + ' ' + CHART_H, preserveAspectRatio: 'xMidYMid meet', role: 'img' },
      'lc-chart__svg'
    );

    // 点位点击上报，动作里可用 {{ event.label }} / {{ event.value }}
    var bindPoint = function (shape, item) {
      shape.addEventListener('click', function () {
        runEvent(node, 'point-click', { label: item.label, value: item.value });
      });
      return shape;
    };

    if (type === 'pie') {
      var cx = CHART_W / 2;
      var cy = CHART_H / 2;
      var radius = Math.min(CHART_W, CHART_H) / 2 - 20;
      var angle = -Math.PI / 2;
      series.forEach(function (item, index) {
        var ratio = Math.max(item.value, 0) / total;
        var start = angle;
        var end = angle + ratio * Math.PI * 2;
        angle = end;
        var color = palette[index % palette.length];
        var shape;
        if (ratio >= 0.9999) {
          shape = svgEl('circle', { cx: cx, cy: cy, r: radius, fill: color }, 'lc-chart__shape');
        } else {
          var x1 = cx + radius * Math.cos(start);
          var y1 = cy + radius * Math.sin(start);
          var x2 = cx + radius * Math.cos(end);
          var y2 = cy + radius * Math.sin(end);
          var large = end - start > Math.PI ? 1 : 0;
          shape = svgEl(
            'path',
            {
              d: 'M ' + cx + ' ' + cy + ' L ' + x1 + ' ' + y1 +
                ' A ' + radius + ' ' + radius + ' 0 ' + large + ' 1 ' + x2 + ' ' + y2 + ' Z',
              fill: color
            },
            'lc-chart__shape'
          );
        }
        svg.appendChild(bindPoint(shape, item));
        if (props.showValue === true && ratio >= 0.06) {
          var mid = (start + end) / 2;
          var percent = svgEl(
            'text',
            {
              x: cx + Math.cos(mid) * radius * 0.62,
              y: cy + Math.sin(mid) * radius * 0.62,
              'text-anchor': 'middle',
              'dominant-baseline': 'middle'
            },
            'lc-chart__slice-text'
          );
          percent.textContent = Math.round(ratio * 100) + '%';
          svg.appendChild(percent);
        }
      });
    } else {
      // 坐标轴范围：把 0 纳入，再向上留 10% 余量
      var values = series.map(function (item) { return item.value; });
      var max = Math.max.apply(null, values.concat([0]));
      var min = Math.min.apply(null, values.concat([0]));
      if (max === min) max = min + 1;
      max = max + (max - min) * 0.1;
      var band = CHART_VIEW.w / Math.max(series.length, 1);
      var bandCenter = function (index) { return CHART_VIEW.x + band * (index + 0.5); };
      var yOf = function (value) {
        return CHART_VIEW.y + CHART_VIEW.h - ((value - min) / (max - min)) * CHART_VIEW.h;
      };

      var grid = svgEl('g', null, 'lc-chart__grid');
      for (var step = 0; step <= 3; step += 1) {
        var gridValue = min + ((max - min) * step) / 3;
        var gridY = yOf(gridValue);
        grid.appendChild(
          svgEl(
            'line',
            { x1: CHART_VIEW.x, y1: gridY, x2: CHART_VIEW.x + CHART_VIEW.w, y2: gridY },
            null
          )
        );
        var gridLabel = svgEl(
          'text',
          { x: CHART_VIEW.x - 6, y: gridY, 'text-anchor': 'end', 'dominant-baseline': 'middle' },
          null
        );
        gridLabel.textContent = chartValue(gridValue);
        grid.appendChild(gridLabel);
      }
      svg.appendChild(grid);
      svg.appendChild(
        svgEl(
          'line',
          { x1: CHART_VIEW.x, y1: CHART_VIEW.y, x2: CHART_VIEW.x, y2: CHART_VIEW.y + CHART_VIEW.h },
          'lc-chart__axis'
        )
      );
      svg.appendChild(
        svgEl(
          'line',
          {
            x1: CHART_VIEW.x,
            y1: CHART_VIEW.y + CHART_VIEW.h,
            x2: CHART_VIEW.x + CHART_VIEW.w,
            y2: CHART_VIEW.y + CHART_VIEW.h
          },
          'lc-chart__axis'
        )
      );

      // 横轴标签过多时隔点取样，避免文字重叠
      var tickStep = Math.max(1, Math.ceil(series.length / 8));
      series.forEach(function (item, index) {
        if (index % tickStep !== 0) return;
        var tick = svgEl(
          'text',
          { x: bandCenter(index), y: CHART_H - 6, 'text-anchor': 'middle' },
          'lc-chart__tick'
        );
        tick.textContent = item.label;
        svg.appendChild(tick);
      });

      if (type === 'line') {
        var points = series.map(function (item, index) {
          return { x: bandCenter(index), y: yOf(item.value) };
        });
        svg.appendChild(
          svgEl(
            'polyline',
            {
              points: points.map(function (point) { return point.x + ',' + point.y; }).join(' '),
              stroke: palette[0]
            },
            'lc-chart__line'
          )
        );
        series.forEach(function (item, index) {
          // 透明大圆扩大点击热区
          var hit = svgEl(
            'circle',
            { cx: points[index].x, cy: points[index].y, r: 9, fill: 'transparent' },
            'lc-chart__shape'
          );
          svg.appendChild(bindPoint(hit, item));
          svg.appendChild(
            svgEl(
              'circle',
              { cx: points[index].x, cy: points[index].y, r: 3, fill: palette[0] },
              'lc-chart__shape'
            )
          );
          if (props.showValue === true) {
            var pointText = svgEl(
              'text',
              { x: points[index].x, y: points[index].y - 9, 'text-anchor': 'middle' },
              'lc-chart__value'
            );
            pointText.textContent = chartValue(item.value);
            svg.appendChild(pointText);
          }
        });
      } else {
        var barWidth = Math.min(28, band * 0.58);
        var baseline = yOf(0);
        series.forEach(function (item, index) {
          var top = yOf(item.value);
          var bar = svgEl(
            'rect',
            {
              x: bandCenter(index) - barWidth / 2,
              y: Math.min(top, baseline),
              width: barWidth,
              height: Math.abs(baseline - top),
              fill: palette[index % palette.length],
              'fill-opacity': 0.88,
              rx: 2
            },
            'lc-chart__shape'
          );
          svg.appendChild(bindPoint(bar, item));
          if (props.showValue === true) {
            var barText = svgEl(
              'text',
              { x: bandCenter(index), y: Math.min(top, baseline) - 5, 'text-anchor': 'middle' },
              'lc-chart__value'
            );
            barText.textContent = chartValue(item.value);
            svg.appendChild(barText);
          }
        });
      }
    }

    wrap.appendChild(svg);

    if (props.showLegend !== false) {
      var items = type === 'line'
        ? [{ label: '数值', color: palette[0] }]
        : series.map(function (item, index) {
          return { label: item.label, color: palette[index % palette.length] };
        });
      var legend = el('div', 'lc-chart__legend', null, null);
      items.forEach(function (item) {
        var entry = el('span', 'lc-chart__legend-item', null, item.label);
        var dot = el('i', null, null, null);
        dot.style.background = item.color;
        entry.insertBefore(dot, entry.firstChild);
        legend.appendChild(entry);
      });
      wrap.appendChild(legend);
    }
    return wrap;
  }

  function jsonType(value) {
    if (value === null) return 'null';
    if (Array.isArray(value)) return 'array';
    return typeof value;
  }

  // JSON 视图：按默认层数展开，折叠状态按节点保存在 FOLDED 里
  function buildJsonView(node) {
    var props = node.props || {};
    var theme = props.theme === 'dark' ? 'dark' : 'light';
    var wrap = el('div', 'lc-json-view is-' + theme, node.style);
    var head = el('div', 'lc-json-view__head', null, 'JSON');
    wrap.appendChild(head);

    var data = node.__data;
    if (data == null) {
      wrap.appendChild(el('div', 'lc-json-view__empty', null, '暂无数据'));
      return wrap;
    }

    if (!FOLDED[node.id]) FOLDED[node.id] = {};
    var folded = FOLDED[node.id];
    var maxDepth = Number(props.defaultDepth);
    if (!Number.isFinite(maxDepth) || maxDepth < 0) maxDepth = 2;

    if (props.showCopy !== false) {
      var copyBtn = el('button', 'lc-json-view__copy', null, '复制');
      copyBtn.type = 'button';
      copyBtn.addEventListener('click', function () {
        var text;
        try {
          text = JSON.stringify(data, null, 2);
        } catch (error) {
          text = '';
        }
        if (!text || !navigator.clipboard || !navigator.clipboard.writeText) return;
        navigator.clipboard.writeText(text).then(function () {
          copyBtn.textContent = '已复制';
          setTimeout(function () { copyBtn.textContent = '复制'; }, 1200);
        }).catch(function () {});
      });
      head.appendChild(copyBtn);
    }

    var body = el('div', 'lc-json-view__body', null, null);
    var appendRow = function (value, key, depth, path) {
      var type = jsonType(value);
      var expandable = type === 'object' || type === 'array';
      var hasOverride = Object.prototype.hasOwnProperty.call(folded, path);
      var expanded = expandable ? (hasOverride ? folded[path] : depth < maxDepth) : false;
      var preview;
      if (type === 'array') preview = '[ ' + value.length + ' 项 ]';
      else if (type === 'object') preview = '{ ' + Object.keys(value).length + ' 项 }';
      else if (type === 'string') preview = '"' + (value.length > 120 ? value.slice(0, 120) + '…' : value) + '"';
      else preview = String(value);

      var row = el('div', 'lc-json-view__row', null, null);
      row.style.paddingLeft = (depth * 14) + 'px';
      if (expandable) {
        var toggle = el('button', 'lc-json-view__toggle', null, expanded ? '▾' : '▸');
        toggle.type = 'button';
        toggle.addEventListener('click', function () {
          folded[path] = !expanded;
          render();
        });
        row.appendChild(toggle);
      } else {
        row.appendChild(el('span', 'lc-json-view__toggle is-placeholder', null, null));
      }
      row.appendChild(el('span', 'lc-json-view__key', null, key));
      row.appendChild(el('span', 'lc-json-view__colon', null, ':'));
      row.appendChild(el('span', 'lc-json-view__value is-' + type, null, preview));
      body.appendChild(row);

      if (!expandable || !expanded) return;
      Object.keys(value).forEach(function (childKey) {
        appendRow(value[childKey], childKey, depth + 1, path + '/' + childKey);
      });
    };

    var rootType = jsonType(data);
    if (rootType === 'object' || rootType === 'array') {
      Object.keys(data).forEach(function (key) {
        appendRow(data[key], key, 0, key);
      });
    } else {
      appendRow(data, '(root)', 0, '(root)');
    }
    wrap.appendChild(body);
    return wrap;
  }

  // 标签页：props.tabs 决定标签栏，插槽名按标签下标映射到 tab1 ~ tab6
  function buildTabs(node, scope) {
    var props = node.props || {};
    var tabs = [];
    (Array.isArray(props.tabs) ? props.tabs : []).forEach(function (tab, index) {
      if (tab && typeof tab === 'object') {
        var key = String(tab.key != null ? tab.key : 'tab' + (index + 1));
        tabs.push({ key: key, title: String(tab.title != null ? tab.title : key) });
        return;
      }
      tabs.push({ key: String(tab), title: String(tab) });
    });

    var wrap = el('div', 'lc-tabs is-' + (props.type === 'card' ? 'card' : 'line'), node.style);
    if (!tabs.length) {
      wrap.appendChild(el('div', 'lc-tabs__empty', null, '暂无标签'));
      return wrap;
    }

    // 当前标签：运行时选择优先，其次 props.activeKey，都没有时取第一个
    var activeKey = TAB_STATE[node.id] || (props.activeKey != null ? String(props.activeKey) : '');
    var activeIndex = -1;
    tabs.forEach(function (tab, index) {
      if (activeIndex < 0 && tab.key === activeKey) activeIndex = index;
    });
    if (activeIndex < 0) activeIndex = 0;

    var nav = el('div', 'lc-tabs__nav', null, null);
    nav.setAttribute('role', 'tablist');
    tabs.forEach(function (tab, index) {
      var btn = el('button', 'lc-tabs__tab' + (index === activeIndex ? ' is-active' : ''), null, tab.title);
      btn.type = 'button';
      btn.setAttribute('role', 'tab');
      btn.addEventListener('click', function () {
        TAB_STATE[node.id] = tab.key;
        render();
        runEvent(node, 'tab-change', tab.key);
      });
      nav.appendChild(btn);
    });
    wrap.appendChild(nav);

    var body = el('div', 'lc-tabs__body', null, null);
    var slotName = 'tab' + (activeIndex + 1);
    var list = (node.slots && node.slots[slotName]) || [];
    if (list.length) {
      list.forEach(function (child) {
        var childEl = build(child, scope);
        if (childEl) body.appendChild(childEl);
      });
    } else {
      body.appendChild(el('div', 'lc-tabs__empty', null, '该标签暂无插槽内容'));
    }
    wrap.appendChild(body);
    return wrap;
  }

  // 图片：{{ }} 插值后取地址，空地址与加载失败都退化到占位
  function buildImage(node, scope) {
    var props = node.props || {};
    var figure = el('figure', 'lc-image', node.style);
    var src = String(resolve(props.src, scope) || '').trim();
    var alt = String(resolve(props.alt, scope) || '');
    var fit = ['cover', 'contain', 'fill'].indexOf(props.fit) >= 0 ? props.fit : 'cover';

    var placeholder = function (text) {
      var box = el('div', 'lc-image__placeholder', null, null);
      box.appendChild(el('span', 'lc-image__icon', null, '▧'));
      box.appendChild(el('span', 'lc-image__text', null, text));
      return box;
    };

    if (!src) {
      figure.appendChild(placeholder('未设置图片地址'));
      return figure;
    }

    var image = el('img', 'lc-image__img', null, null);
    image.src = src;
    image.alt = alt;
    image.loading = 'lazy';
    image.style.objectFit = fit;
    image.addEventListener('error', function () {
      // 加载失败换成占位，避免导出页出现破图
      var box = placeholder('图片加载失败');
      if (image.parentNode) image.parentNode.replaceChild(box, image);
    });
    figure.appendChild(image);
    return figure;
  }

  // 实时折线：窗口与定时器按节点 id 保存，整页重绘不会叠加轮询
  var REALTIME = {};

  function realtimeState(node) {
    if (!REALTIME[node.id]) REALTIME[node.id] = { values: [], timer: null, ready: false };
    return REALTIME[node.id];
  }

  function realtimeNumber(node, raw) {
    if (raw == null || raw === '') return null;
    if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
    if (typeof raw === 'string') {
      var parsed = Number(raw);
      return Number.isFinite(parsed) ? parsed : null;
    }
    if (typeof raw === 'object') {
      var field = (node.props && node.props.valueField) || 'value';
      return realtimeNumber(node, pickPath(raw, field));
    }
    return null;
  }

  function realtimeCapacity(node) {
    var size = Number(node.props && node.props.windowSize);
    return Number.isFinite(size) && size >= 2 ? Math.floor(size) : 30;
  }

  // 只用节点自身数据源做初始窗口，数据源加载完成后重灌一次
  function initRealtime(node) {
    var state = realtimeState(node);
    // 按数据源引用比较：轮询追加的数据不会被下一次重绘冲掉
    if (state.hasSource && state.source === node.__data) return state;
    state.hasSource = true;
    state.source = node.__data;
    var data = node.__data;
    var values = [];
    if (Array.isArray(data)) {
      data.forEach(function (item) {
        var value = realtimeNumber(node, item);
        if (value != null) values.push(value);
      });
      values = values.slice(-realtimeCapacity(node));
    } else if (data != null) {
      var single = realtimeNumber(node, data);
      if (single != null) values.push(single);
    }
    state.values = values;
    return state;
  }

  function pushRealtime(node, raw, silent) {
    var value = realtimeNumber(node, raw);
    if (value == null) return;
    var state = realtimeState(node);
    state.values.push(value);
    var size = realtimeCapacity(node);
    if (state.values.length > size) state.values.splice(0, state.values.length - size);
    if (!silent) render();
  }

  function startRealtime(node) {
    var state = realtimeState(node);
    var props = node.props || {};
    var url = String(resolve(props.url, { state: STATE, sources: SOURCES }) || '').trim();
    // 地址没变就不动定时器：render() 会反复重建 DOM，这里靠已启动地址去重
    if (state.url === url) return;
    if (state.timer) {
      clearInterval(state.timer);
      state.timer = null;
    }
    state.url = url;
    if (!url) return;
    var interval = Math.max(200, Number(props.interval) || 2000);
    state.timer = setInterval(function () {
      fetch(url)
        .then(function (response) {
          if (!response.ok) throw new Error('HTTP ' + response.status);
          return response.json();
        })
        .then(function (data) {
          pushRealtime(node, data);
        })
        .catch(function () {
          // 失败静默等待下一轮
        });
    }, interval);
  }

  function buildRealtimeLine(node) {
    var state = initRealtime(node);
    var values = state.values;
    var last = values.length ? values[values.length - 1] : null;
    var wrap = el('div', 'lc-realtime-line', node.style);

    var head = el('div', 'lc-realtime-line__head', null, null);
    head.appendChild(el('span', 'lc-realtime-line__label', null, '实时趋势'));
    head.appendChild(el('span', 'lc-realtime-line__current', null, last == null ? '—' : chartValue(last)));
    wrap.appendChild(head);

    if (!values.length) {
      wrap.appendChild(el('div', 'lc-realtime-line__empty', null, '等待数据…'));
    } else {
      // 固定 100×40 坐标系，靠 preserveAspectRatio="none" 拉伸填充
      var svg = svgEl(
        'svg',
        { viewBox: '0 0 100 40', preserveAspectRatio: 'none', role: 'img' },
        'lc-realtime-line__svg'
      );
      var min = Math.min.apply(null, values);
      var max = Math.max.apply(null, values);
      var span = max - min;
      var coords = values.map(function (value, index) {
        var ratio = span === 0 ? 0.5 : (value - min) / span;
        var x = values.length === 1 ? 100 : (index / (values.length - 1)) * 100;
        return { x: x, y: 5 + (1 - ratio) * 30 };
      });
      var points = coords.map(function (point) { return point.x + ',' + point.y; }).join(' ');
      svg.appendChild(svgEl('polygon', { points: '0,40 ' + points + ' 100,40' }, 'lc-realtime-line__area'));
      svg.appendChild(
        svgEl('polyline', { points: points, 'vector-effect': 'non-scaling-stroke' }, 'lc-realtime-line__line')
      );
      var dot = coords[coords.length - 1];
      svg.appendChild(svgEl('circle', { cx: dot.x, cy: dot.y, r: 2 }, 'lc-realtime-line__dot'));
      wrap.appendChild(svg);
    }

    startRealtime(node);
    return wrap;
  }

  function build(node, parentScope) {
    // 作用域逐层合并：外层的 item/index 对内层可见，data 始终指本节点自己的数据
    var scope = mergeScope(parentScope, { data: node.__data || null, state: STATE, sources: SOURCES });
    var repeat = node.repeat;
    if (!repeat || !repeat.list) return buildOne(node, scope);

    var list = [];
    try {
      list = evaluate(repeat.list, scope);
    } catch (error) {
      console.warn('[lc] 循环表达式求值失败', repeat.list, error);
    }
    if (!Array.isArray(list)) list = [];

    // 用文档片段承载多份，父级 appendChild 时自动铺开
    var frag = document.createDocumentFragment();
    list.forEach(function (item, index) {
      var local = {};
      local[repeat.itemName || 'item'] = item;
      local[repeat.indexName || 'index'] = index;
      frag.appendChild(buildOne(node, mergeScope(scope, local)));
    });
    return frag;
  }

  function buildOne(node, scope) {
    var kids = children(node);

    if (node.type === 'LcPage') {
      var page = el('section', 'lc-page', node.style);
      kids.forEach(function (child) {
        var childEl = build(child, scope);
        if (childEl) page.appendChild(childEl);
      });
      return page;
    }
    if (node.type === 'LcBox') {
      var box = el('div', 'lc-box', node.style);
      kids.forEach(function (child) {
        var childEl = build(child, scope);
        if (childEl) box.appendChild(childEl);
      });
      return box;
    }
    if (node.type === 'LcIf') {
      // 条件不成立时整块不渲染，子节点也不会被创建
      var show = true;
      var when = (node.props && node.props.when) || '';
      if (String(when).trim()) {
        try {
          show = Boolean(evaluate(when, scope));
        } catch (error) {
          show = true;
        }
      }
      var block = el('div', 'lc-if', node.style);
      if (show) {
        kids.forEach(function (child) {
          var childEl = build(child, scope);
          if (childEl) block.appendChild(childEl);
        });
      }
      return block;
    }
    if (node.type === 'LcPages') {
      var pages = normalizePages(node.props && node.props.pages);
      var pagesEl = el('section', 'lc-pages', node.style);
      if (!pages.length) {
        pagesEl.appendChild(el('div', 'lc-pages-empty', null, '多页容器还没有配置页面'));
        return pagesEl;
      }

      var active = node.props && node.props.activeKey;
      var activePage = null;
      pages.forEach(function (page) {
        if (!activePage && page.key === active) activePage = page;
      });
      if (!activePage) activePage = pages[0];

      if (node.props && node.props.showNav !== false && pages.length > 1) {
        var nav = el('nav', 'lc-pages-nav', null, null);
        pages.forEach(function (page) {
          var tab = el(
            'button',
            'lc-pages-tab' + (page.key === activePage.key ? ' is-active' : ''),
            null,
            page.title
          );
          tab.type = 'button';
          tab.addEventListener('click', function () {
            node.props = Object.assign({}, node.props, { activeKey: page.key });
            render();
          });
          nav.appendChild(tab);
        });
        pagesEl.appendChild(nav);
      }

      var pagesBody = el('div', 'lc-pages-body', null, null);
      ((node.slots && node.slots[activePage.key]) || []).forEach(function (child) {
        var childEl = build(child, scope);
        if (childEl) pagesBody.appendChild(childEl);
      });
      pagesEl.appendChild(pagesBody);
      return pagesEl;
    }
    if (node.type === 'LcDialog') {
      var dialogProps = node.props || {};
      // 默认关闭时不渲染，只留一条注释，便于阅读导出源码
      if (dialogProps.visible !== true) {
        return document.createComment('弹层：' + String(dialogProps.title || '未命名'));
      }

      var dialogMask = el('div', 'lc-dialog-mask', null, null);
      dialogMask.addEventListener('click', function (event) {
        if (event.target !== dialogMask) return;
        if (dialogProps.maskClosable === false) return;
        runEvent(node, 'close', null);
      });

      var dialogPanel = el('div', 'lc-dialog-panel', node.style);
      dialogPanel.setAttribute('role', 'dialog');
      var dialogWidth = Number(dialogProps.width);
      dialogPanel.style.width =
        (Number.isFinite(dialogWidth) && dialogWidth > 0 ? dialogWidth : 480) + 'px';

      var dialogHead = el('div', 'lc-dialog-head', null, null);
      dialogHead.appendChild(
        el('span', 'lc-dialog-title', null, String(dialogProps.title || '弹层'))
      );
      if (dialogProps.showClose !== false) {
        var dialogClose = el('button', 'lc-dialog-close', null, '×');
        dialogClose.type = 'button';
        dialogClose.addEventListener('click', function () {
          runEvent(node, 'close', null);
        });
        dialogHead.appendChild(dialogClose);
      }
      dialogPanel.appendChild(dialogHead);

      var dialogBody = el('div', 'lc-dialog-body', null, null);
      kids.forEach(function (child) {
        var childEl = build(child, scope);
        if (childEl) dialogBody.appendChild(childEl);
      });
      dialogPanel.appendChild(dialogBody);
      dialogMask.appendChild(dialogPanel);
      return dialogMask;
    }
    if (node.type === 'LcForm') {
      var formEl = el('form', 'lc-form', node.style);
      // 标记表单来源节点：重绘后按 id 找回输入值
      formEl.setAttribute('data-node-id', node.id);
      formEl.addEventListener('submit', function (event) {
        event.preventDefault();
        submitForm(node, formEl);
      });

      var formBody = el('div', 'lc-form-body', null, null);
      ((node.slots && node.slots.default) || []).forEach(function (child) {
        if (child.type === 'LcFormItem') {
          formBody.appendChild(buildFormItem(child));
          return;
        }
        var childEl = build(child, scope);
        if (childEl) formBody.appendChild(childEl);
      });
      formEl.appendChild(formBody);

      var formStatus = el('p', 'lc-form-status', null, '');
      formStatus.style.display = 'none';
      formEl.appendChild(formStatus);

      var formFooter = el('div', 'lc-form-footer', null, null);
      var submitBtn = el(
        'button',
        'lc-button lc-form-submit',
        null,
        String((node.props && node.props.submitText) || '提交')
      );
      submitBtn.type = 'submit';
      formFooter.appendChild(submitBtn);
      formEl.appendChild(formFooter);
      return formEl;
    }
    if (node.type === 'LcFormItem') {
      return buildFormItem(node);
    }
    if (node.type === 'LcText') {
      return el('span', 'lc-text', node.style, resolve(node.props && node.props.text, scope));
    }
    if (node.type === 'LcButton') {
      var button = el('button', 'lc-button', node.style, resolve(node.props && node.props.text, scope));
      button.addEventListener('click', function () {
        // 传入本份数据的作用域，循环体内的动作参数才能取到 item
        runActions(node, scope);
      });
      return button;
    }
    if (node.type === 'LcDataView') {
      return el('div', 'lc-data-view', node.style, dataViewText(node));
    }
    // 展示组件：数据都来自节点自身的数据源解析结果
    if (node.type === 'LcDataTable') {
      return buildDataTable(node, scope);
    }
    if (node.type === 'LcChart') {
      return buildChart(node);
    }
    if (node.type === 'LcJsonView') {
      return buildJsonView(node);
    }
    if (node.type === 'LcTabs') {
      return buildTabs(node, scope);
    }
    if (node.type === 'LcImage') {
      return buildImage(node, scope);
    }
    if (node.type === 'LcRealtimeLine') {
      return buildRealtimeLine(node);
    }
    return el('div', null, node.style, '未知组件：' + node.type);
  }

  var rootEl = document.getElementById('lc-root');

  function render() {
    // 重绘会重建整棵 DOM：先存表单输入，画完再回填
    captureFormValues();
    rootEl.innerHTML = '';
    rootEl.appendChild(build(DOC));
    restoreFormValues();
  }

  function runActions(sourceNode, baseScope) {
    (sourceNode.events || []).forEach(function (binding) {
      if (binding.on !== 'click') return;
      (binding.actions || []).forEach(function (action) {
        exec(action, sourceNode, null, 0, baseScope);
      });
    });
  }

  function exec(op, sourceNode, eventPayload, depth, baseScope) {
    if (!op || !op.type) return;
    if (depth > 8) return;
    var scope = mergeScope({ event: eventPayload || {}, state: STATE, sources: SOURCES }, baseScope);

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
    if (op.type === 'switchPage') {
      var pageTarget = findNode(op.target || sourceNode.id);
      if (!pageTarget) return;
      var pageKey = resolve(op.payload && op.payload.page, scope);
      if (!pageKey) return;
      pageTarget.props = Object.assign({}, pageTarget.props, { activeKey: String(pageKey) });
      render();
      return;
    }
    if (op.type === 'request') {
      var url = resolve(op.payload && op.payload.url, scope);
      if (!url) return;
      var method = (op.payload && op.payload.method) || 'GET';
      var body = resolve(op.payload && op.payload.body, scope);
      var params = resolve(op.payload && op.payload.params, scope);
      if (params && typeof params === 'object') {
        var query = new URLSearchParams(params).toString();
        if (query) url += (url.indexOf('?') >= 0 ? '&' : '?') + query;
      }
      var requestOptions = { method: method };
      if (method !== 'GET' && body != null) {
        requestOptions.headers = { 'Content-Type': 'application/json' };
        requestOptions.body = typeof body === 'string' ? body : JSON.stringify(body);
      }
      fetch(url, requestOptions)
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
        exec(action, item.node, detail, (depth || 0) + 1, null);
      });
    });

    // 实时折线的 props.channel 属于组件内部订阅，不走事件绑定，这里按同一套作用域直接推数据
    var pushTarget = detail && detail.value;
    var refreshed = false;
    roots.forEach(function (rootNode) {
      walk(rootNode, function (node) {
        if (node.type !== 'LcRealtimeLine') return;
        var nodeChannel = String((node.props && node.props.channel) || '').trim();
        if (!nodeChannel) return;
        if (keys.indexOf(nodeChannel) < 0) return;
        pushRealtime(node, pushTarget, true);
        refreshed = true;
      });
    });
    // 只有真的追加了数据才重绘，避免普通消息把表单输入清空
    if (refreshed) render();
  }

  // 启动时加载数据源；HTTP 结果同时写入 sources 与节点自身
  // 相同的请求（地址 / 方法 / 参数 / 请求头）只发一次，其余节点共享同一份结果
  function loadSources() {
    var groups = {};
    var groupList = [];
    var pendingRealtime = false;

    walk(DOC, function (node) {
      var binding = node.__binding;
      if (!binding) return;
      if (binding.kind === 'static') {
        node.__data = binding.value;
        if (binding.name) SOURCES[binding.name] = binding.value;
        // 实时折线的初始窗口依赖数据源，静态值写入后补一次重绘
        if (node.type === 'LcRealtimeLine') pendingRealtime = true;
        return;
      }
      if (binding.kind !== 'http' || !binding.url) return;

      var key = [
        binding.url,
        binding.method || 'GET',
        JSON.stringify(binding.params || {}),
        JSON.stringify(binding.headers || {})
      ].join('|');
      var group = groups[key];
      if (!group) {
        group = { binding: binding, members: [] };
        groups[key] = group;
        groupList.push(group);
      }
      group.members.push(node);
      STATUS[node.id] = 'loading';
    });

    groupList.forEach(function (group) {
      var binding = group.binding;
      var init = { method: binding.method || 'GET' };
      if (binding.headers && Object.keys(binding.headers).length) {
        init.headers = binding.headers;
      }
      fetch(applyQuery(binding.url, binding.params), init)
        .then(function (response) {
          if (!response.ok) throw new Error('HTTP ' + response.status);
          return response.json();
        })
        .then(function (data) {
          // 每个节点按自己的取值路径裁剪，同一份响应可以喂给不同列
          group.members.forEach(function (node) {
            var value = pickPath(data, binding.pick);
            node.__data = value;
            STATUS[node.id] = 'success';
            if (binding.name) SOURCES[binding.name] = value;
          });
          render();
        })
        .catch(function (error) {
          group.members.forEach(function (node) {
            STATUS[node.id] = 'error';
            ERRORS[node.id] = (error && error.message) || '请求失败';
          });
          render();
        });
    });

    if (pendingRealtime) render();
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
  // 页面宽度跟随文档根节点，宽看板不会被固定容器裁掉
  const css = baseCss(rootWidthCss(doc));
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(title)}</title>
<style>${css}</style>
</head>
<body>
<div id="lc-root"></div>
<script>
${runtimeScript(data)}
</script>
</body>
</html>`;
}

// 静态导出时求值：拿不到真实数据就按空处理，宁可少渲染也不产出坏模板
function safeEvaluate(evaluate, expression, node) {
  if (typeof evaluate !== 'function' || !expression) return undefined;
  // sanitize 已把 data 转成 __binding，静态值在导出阶段依然可读
  const binding = node?.__binding || node?.data;
  try {
    return evaluate(expression, {
      data: binding?.kind === 'static' ? binding.value : null,
    });
  } catch {
    return undefined;
  }
}

// 表格列宽 / 对齐：与运行时的 applyColStyle 保持一致
function columnAttrs(col) {
  const rules = [];
  if (col.width != null && col.width !== '') {
    rules.push(`width:${typeof col.width === 'number' ? `${col.width}px` : col.width}`);
  }
  if (['left', 'center', 'right'].includes(col.align)) rules.push(`text-align:${col.align}`);
  return rules.length ? ` style="${escapeHtml(rules.join(';'))}"` : '';
}

// 列字段（a.b / a[0].b）转成模板里安全的取值表达式
function rowCellExpr(key) {
  const segments = String(key)
    .replace(/\[(\d+)\]/g, '.$1')
    .split('.')
    .filter(Boolean);
  if (!segments.length) return 'row';
  return `row${segments
    .map((segment) => (/^\d+$/.test(segment) ? `?.[${segment}]` : `?.${segment}`))
    .join('')}`;
}

/**
 * 递归生成静态 Vue 模板
 * ctx：{ evaluate, consts, seq, tableSeq, chartSeq, skeletons }，
 * 循环与条件在导出时求值并固化为常量，展示组件登记为"数据入口"骨架
 */
function buildTemplate(node, depth, ctx) {
  const pad = '  '.repeat(depth);
  const style = styleString(node.style);
  const styleAttr = style ? ` style="${escapeHtml(style)}"` : '';
  const attrs = [];

  // 循环：静态模板无法跟随运行时数据，按导出时的列表固化成 v-for 常量
  const repeat = node.repeat && String(node.repeat.list || '').trim() ? node.repeat : null;
  if (repeat) {
    const itemName = repeat.itemName || 'item';
    const indexName = repeat.indexName || 'index';
    const list = safeEvaluate(ctx.evaluate, repeat.list, node);
    const constName = `REPEAT_${(ctx.seq += 1)}`;
    ctx.consts.push(`const ${constName} = ${JSON.stringify(Array.isArray(list) ? list : [])};`);
    attrs.push(`v-for="(${itemName}, ${indexName}) in ${constName}"`);
    // key 优先用业务字段，缺失时退回下标
    attrs.push(`:key="${repeat.keyField ? `${itemName}.${repeat.keyField}` : indexName}"`);
  }
  const loopAttr = attrs.length ? ` ${attrs.join(' ')}` : '';

  // 多页容器：静态导出只保留当前页面，接入路由后可替换为真实导航
  if (node.type === 'LcPages') {
    const pages = normalizePages(node.props?.pages);
    const activeKey = node.props?.activeKey;
    const active = pages.find((page) => page.key === activeKey) || pages[0];
    if (!active) {
      return `${pad}<div class="lc-pages"${styleAttr}${loopAttr}></div>`;
    }
    const pageHtml = childrenOfSlot(node, active.key)
      .map((child) => buildTemplate(child, depth + 1, ctx))
      .filter(Boolean)
      .join('\n');
    return `${pad}<div class="lc-pages"${styleAttr}${loopAttr}>\n${pad}  <!-- 多页容器：静态导出只保留当前页面「${escapeHtml(
      active.title,
    )}」 -->\n${pageHtml}\n${pad}</div>`;
  }

  // 展示组件：静态导出给"可接数据的骨架"，列头 / 结构固定，数据交给声明好的变量
  if (node.type === 'LcDataTable') {
    const columns = Array.isArray(node.props?.columns)
      ? node.props.columns.filter((col) => col && col.key != null && col.key !== '')
      : [];
    const name = `rows${(ctx.tableSeq = (ctx.tableSeq || 0) + 1)}`;
    ctx.skeletons.push({ kind: 'table', name });

    const head = columns
      .map(
        (col) =>
          `<th${columnAttrs(col)}>${escapeHtml(col.title != null && col.title !== '' ? col.title : col.key)}</th>`,
      )
      .join('');
    const cells = columns
      .map((col) => `<td${columnAttrs(col)}>{{ ${rowCellExpr(col.key)} }}</td>`)
      .join('');

    // 没有列配置时只留提示行；有列时用 rows 变量生成行，并带空态
    const body = columns.length
      ? `${pad}    <tr v-if="!${name}.length"><td class="lc-data-table__empty" colspan="${columns.length}">暂无数据</td></tr>\n${pad}    <tr v-for="(row, rowIndex) in ${name}" :key="rowIndex">\n${pad}      ${cells}\n${pad}    </tr>\n`
      : `${pad}    <tr><td class="lc-data-table__empty">暂无列配置</td></tr>\n`;
    return `${pad}<div class="lc-data-table"${styleAttr}${loopAttr}>\n${pad}  <!-- 数据入口：给 ${name} 赋值（[{ 字段: 值 }]）即可渲染 -->\n${pad}  <table>\n${pad}    <thead><tr>${head}</tr></thead>\n${pad}    <tbody>\n${body}${pad}    </tbody>\n${pad}  </table>\n${pad}</div>`;
  }
  if (node.type === 'LcChart') {
    const chartType = ['line', 'bar', 'pie'].includes(node.props?.chartType)
      ? node.props.chartType
      : 'bar';
    // 饼图需要弧线几何，骨架只给数据入口，避免在导出侧再写一套坐标系
    if (chartType === 'pie') {
      return `${pad}<div class="lc-chart"${styleAttr}${loopAttr}>\n${pad}  <!-- 饼图骨架：给 series 赋值（[{ label, value }]）后渲染 -->\n${pad}  <div class="lc-chart__empty">饼图骨架：接入数据后渲染</div>\n${pad}</div>`;
    }
    const name = `series${(ctx.chartSeq = (ctx.chartSeq || 0) + 1)}`;
    const suffix = name.replace('series', '');
    ctx.skeletons.push({ kind: chartType, name });
    if (chartType === 'line') {
      return `${pad}<div class="lc-chart"${styleAttr}${loopAttr}>\n${pad}  <!-- 数据入口：给 ${name} 赋值（[{ label, value }]） -->\n${pad}  <div v-if="!${name}.length" class="lc-chart__empty">暂无数据</div>\n${pad}  <svg v-else viewBox="0 0 100 40" preserveAspectRatio="none" class="lc-chart__svg">\n${pad}    <polyline :points="linePoints${suffix}" class="lc-chart__line" vector-effect="non-scaling-stroke" />\n${pad}  </svg>\n${pad}</div>`;
    }
    return `${pad}<div class="lc-chart"${styleAttr}${loopAttr}>\n${pad}  <!-- 数据入口：给 ${name} 赋值（[{ label, value }]） -->\n${pad}  <div v-if="!${name}.length" class="lc-chart__empty">暂无数据</div>\n${pad}  <div v-else class="lc-chart__bars">\n${pad}    <div v-for="item in ${name}" :key="item.label" class="lc-chart__bar-item">\n${pad}      <span class="lc-chart__bar" :style="{ height: barHeight${suffix}(item.value) }" />\n${pad}      <span class="lc-chart__bar-label">{{ item.label }}</span>\n${pad}    </div>\n${pad}  </div>\n${pad}</div>`;
  }
  if (node.type === 'LcJsonView') {
    const theme = node.props?.theme === 'dark' ? 'dark' : 'light';
    return `${pad}<div class="lc-json-view is-${theme}"${styleAttr}${loopAttr}>\n${pad}  <!-- JSON 数据来自运行时数据源 -->\n${pad}  <div class="lc-json-view__head">JSON</div>\n${pad}  <div class="lc-json-view__empty">暂无数据</div>\n${pad}</div>`;
  }
  if (node.type === 'LcTabs') {
    const tabs = (Array.isArray(node.props?.tabs) ? node.props.tabs : []).map((tab, index) => {
      if (tab && typeof tab === 'object') {
        const key = String(tab.key ?? `tab${index + 1}`);
        return { key, title: String(tab.title ?? key) };
      }
      return { key: String(tab), title: String(tab) };
    });
    if (!tabs.length) {
      return `${pad}<div class="lc-tabs is-line"${styleAttr}${loopAttr}>\n${pad}  <div class="lc-tabs__empty">暂无标签</div>\n${pad}</div>`;
    }
    const activeKey =
      node.props?.activeKey != null ? String(node.props.activeKey) : tabs[0].key;
    const activeIndex = Math.max(
      0,
      tabs.findIndex((tab) => tab.key === activeKey),
    );
    const nav = tabs
      .map(
        (tab) =>
          `<button class="lc-tabs__tab${tab.key === tabs[activeIndex].key ? ' is-active' : ''}" type="button">${escapeHtml(
            tab.title,
          )}</button>`,
      )
      .join('');
    // 与编辑器一致：只渲染当前标签的插槽
    const panelHtml = childrenOfSlot(node, `tab${activeIndex + 1}`)
      .map((child) => buildTemplate(child, depth + 2, ctx))
      .filter(Boolean)
      .join('\n');
    const panel = panelHtml ? `\n${panelHtml}` : '';
    return `${pad}<div class="lc-tabs is-${node.props?.type === 'card' ? 'card' : 'line'}"${styleAttr}${loopAttr}>\n${pad}  <!-- 静态导出只保留当前标签 -->\n${pad}  <div class="lc-tabs__nav" role="tablist">${nav}</div>\n${pad}  <div class="lc-tabs__body">${panel}\n${pad}  </div>\n${pad}</div>`;
  }

  // 图片：静态地址直接输出，单个 {{ }} 转成 Vue 属性绑定，拼接表达式只留占位
  if (node.type === 'LcImage') {
    const rawSrc = String(node.props?.src ?? '');
    const alt = escapeHtml(node.props?.alt ?? '');
    const fitValue = ['cover', 'contain', 'fill'].includes(node.props?.fit) ? node.props.fit : 'cover';
    const single = /^\s*\{\{([\s\S]+)\}\}\s*$/.exec(rawSrc);
    let imageHtml;
    if (single) {
      imageHtml = `<img class="lc-image__img" style="object-fit:${fitValue}" :src="${escapeHtml(
        single[1].trim(),
      )}" alt="${alt}" />`;
    } else if (rawSrc.includes('{{')) {
      imageHtml = `<div class="lc-image__placeholder"><span class="lc-image__text">动态图片地址需自行绑定</span></div>`;
    } else if (!rawSrc.trim()) {
      imageHtml = `<div class="lc-image__placeholder"><span class="lc-image__icon">▧</span><span class="lc-image__text">未设置图片地址</span></div>`;
    } else {
      imageHtml = `<img class="lc-image__img" style="object-fit:${fitValue}" src="${escapeHtml(
        rawSrc,
      )}" alt="${alt}" />`;
    }
    return `${pad}<figure class="lc-image"${styleAttr}${loopAttr}>\n${pad}  ${imageHtml}\n${pad}</figure>`;
  }
  if (node.type === 'LcRealtimeLine') {
    // 实时折线依赖轮询与通道消息，静态导出只保留外壳
    return `${pad}<div class="lc-realtime-line"${styleAttr}${loopAttr}>\n${pad}  <!-- 实时数据来自轮询或通道消息，静态导出只保留外壳 -->\n${pad}  <div class="lc-realtime-line__head"><span class="lc-realtime-line__label">实时趋势</span><span class="lc-realtime-line__current">—</span></div>\n${pad}  <div class="lc-realtime-line__empty">等待数据…</div>\n${pad}</div>`;
  }

  const children = childrenOf(node);
  const childHtml = children
    .map((child) => buildTemplate(child, depth + 1, ctx))
    .filter(Boolean)
    .join('\n');
  if (node.type === 'LcForm') {
    return `${pad}<form class="lc-form"${styleAttr}${loopAttr}>\n${pad}  <!-- 静态导出：表单不包含提交逻辑 -->\n${childHtml}\n${pad}  <button class="lc-button lc-form-submit" type="button">${escapeHtml(
      node.props?.submitText || '提交',
    )}</button>\n${pad}</form>`;
  }
  if (node.type === 'LcDialog') {
    // 静态模板没有运行时显隐，按"展开"输出内容，接真实运行时后可换成条件渲染
    return `${pad}<div class="lc-dialog"${styleAttr}${loopAttr}>\n${pad}  <!-- 弹层：静态导出按默认展开输出 -->\n${pad}  <div class="lc-dialog-title">${escapeHtml(
      node.props?.title || '弹层',
    )}</div>\n${childHtml}\n${pad}</div>`;
  }
  if (node.type === 'LcFormItem') {
    const label = escapeHtml(node.props?.label || '表单项');
    const required = node.props?.required ? '<span class="lc-form-star">*</span>' : '';
    const control = node.props?.control || 'input';
    const name = escapeHtml(node.props?.name || 'field');
    const placeholder = escapeHtml(node.props?.placeholder || '');
    let field = '';

    if (control === 'select') {
      const options = Array.isArray(node.props?.options) ? node.props.options : [];
      const optionHtml = options
        .map((option) => {
          const value = escapeHtml(option && typeof option === 'object' ? option.value : option);
          const text = escapeHtml(
            option && typeof option === 'object' ? option.label ?? option.value : option,
          );
          return `<option value="${value}">${text}</option>`;
        })
        .join('');
      field = `<select class="lc-form-input" name="${name}">${optionHtml}</select>`;
    } else if (control === 'switch') {
      field = `<label class="lc-form-switch"><input type="checkbox" name="${name}" /><span>开</span></label>`;
    } else {
      const type = control === 'number' ? 'number' : 'text';
      field = `<input class="lc-form-input" type="${type}" name="${name}" placeholder="${placeholder}" />`;
    }

    return `${pad}<label class="lc-form-item"${styleAttr}${loopAttr}>\n${pad}  <span class="lc-form-item-label">${required}${label}</span>\n${pad}  ${field}\n${pad}</label>`;
  }

  if (node.type === 'LcPage' || node.type === 'LcBox') {
    const tag = node.type === 'LcPage' ? 'section' : 'div';
    const cls = node.type === 'LcPage' ? 'lc-page' : 'lc-box';
    return `${pad}<${tag} class="${cls}"${styleAttr}${loopAttr}>\n${childHtml}\n${pad}</${tag}>`;
  }
  if (node.type === 'LcIf') {
    // 条件在导出时求值：成立就保留内容，不成立直接省略整块
    const when = String(node.props?.when || '').trim();
    const result = when ? safeEvaluate(ctx.evaluate, when, node) : true;
    if (when && result === false) {
      return `${pad}<!-- 条件容器：导出时条件不成立，内容已省略 -->`;
    }
    return `${pad}<div class="lc-if"${styleAttr}${loopAttr}>\n${childHtml}\n${pad}</div>`;
  }
  if (node.type === 'LcText') {
    // 文本里的 {{ }} 本身就是 Vue 插值语法，原样输出可以保留循环字段
    const text = String(node.props?.text ?? '');
    const content = text.includes('{{') ? text : escapeHtml(text);
    return `${pad}<span class="lc-text"${styleAttr}${loopAttr}>${content}</span>`;
  }
  if (node.type === 'LcButton') {
    return `${pad}<button class="lc-button"${styleAttr}${loopAttr}>${escapeHtml(
      node.props?.text,
    )}</button>`;
  }
  if (node.type === 'LcDataView') {
    return `${pad}<div class="lc-data-view"${styleAttr}${loopAttr}>${escapeHtml(
      node.props?.title || '数据视图',
    )}</div>`;
  }
  return `${pad}<div${styleAttr}${loopAttr}>未知组件：${escapeHtml(node.type)}</div>`;
}

/**
 * 生成 Vue 单文件组件（静态模板版，可直接放进 Vue 项目）
 * options.evaluate 用于把循环列表与条件固化成导出时的值
 */
// 展示组件骨架的变量声明：表格给 rows，图表给 series 与换算函数
function skeletonScript(skeletons) {
  if (!skeletons.length) return '';

  const lines = [];
  const kinds = new Set(skeletons.map((item) => item.kind));
  // 只有柱状 / 折线需要 computed 做坐标换算
  const needs = kinds.has('bar') || kinds.has('line') ? 'ref, computed' : 'ref';
  lines.push(`import { ${needs} } from 'vue';`);

  for (const item of skeletons) {
    if (item.kind === 'table') {
      lines.push('');
      lines.push(`// 表格数据：给 ${item.name} 赋值（[{ 字段: 值 }]）即可渲染`);
      lines.push(`const ${item.name} = ref([]);`);
      continue;
    }

    const suffix = item.name.replace('series', '');
    lines.push('');
    lines.push(`// 图表数据：给 ${item.name} 赋值（[{ label, value }]）`);
    lines.push(`const ${item.name} = ref([]);`);

    if (item.kind === 'bar') {
      // 柱高按当前最大值换算成百分比，交给 CSS 撑高
      lines.push(
        `const ${item.name}Max = computed(() => Math.max(1, ...${item.name}.value.map((item) => Number(item.value) || 0)));`,
      );
      lines.push(
        `const barHeight${suffix} = (value) => String(Math.round(((Number(value) || 0) / ${item.name}Max.value) * 100)) + '%';`,
      );
      continue;
    }

    // 折线映射到 100×40 的坐标系，上下各留 5 的边距
    lines.push(`const linePoints${suffix} = computed(() => {`);
    lines.push(`  const list = ${item.name}.value.map((item) => Number(item.value) || 0);`);
    lines.push(`  if (list.length < 2) return '';`);
    lines.push(`  const min = Math.min(...list);`);
    lines.push(`  const max = Math.max(...list);`);
    lines.push(`  const span = max - min || 1;`);
    lines.push(`  return list`);
    lines.push(
      `    .map((value, index) => (index / (list.length - 1)) * 100 + ',' + (5 + (1 - (value - min) / span) * 30))`,
    );
    lines.push(`    .join(' ');`);
    lines.push(`});`);
  }

  return `\n${lines.join('\n')}\n`;
}

export function generateVueSFC(doc, { evaluate } = {}) {
  const clean = sanitize(doc);
  const ctx = { evaluate, consts: [], seq: 0, tableSeq: 0, chartSeq: 0, skeletons: [] };
  const template = buildTemplate(clean, 1, ctx);
  const consts = ctx.consts.length ? `\n${ctx.consts.join('\n')}` : '';
  const skeleton = skeletonScript(ctx.skeletons);
  return `<template>
${template}
</template>

<script setup>
// 由低代码工作台导出：静态模板，样式已内联
// 循环列表与条件在导出时已求值固化，接入真实数据后可替换为响应式来源
${[skeleton, consts].filter(Boolean).join('')}
</script>

<style scoped>
.lc-page { box-sizing: border-box; width: 100%; position: relative; }
.lc-box { box-sizing: border-box; display: flex; flex-direction: column; gap: 8px; position: relative; }
.lc-if { box-sizing: border-box; display: flex; flex-direction: column; gap: 8px; position: relative; }
.lc-pages { box-sizing: border-box; display: flex; flex-direction: column; gap: 16px; }
.lc-dialog { box-sizing: border-box; display: flex; flex-direction: column; gap: 10px; }
.lc-dialog-title { font-size: 16px; font-weight: 600; }
.lc-form { box-sizing: border-box; display: flex; flex-direction: column; gap: 16px; }
.lc-form-item { display: flex; flex-direction: column; gap: 6px; }
.lc-form-item-label { font-size: 13px; }
.lc-form-star { margin-right: 2px; color: #cf1322; }
.lc-form-input { box-sizing: border-box; width: 100%; padding: 6px 8px; border: 1px solid rgba(31, 35, 40, 0.22); border-radius: 4px; font-size: 13px; }
.lc-form-switch { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; }
.lc-form-submit { padding: 7px 18px; border: none; border-radius: 6px; background: #1677ff; color: #fff; font-size: 13px; }
.lc-text { display: inline-block; line-height: 1.6; white-space: pre-wrap; }
.lc-button { align-self: flex-start; padding: 8px 16px; border: 1px solid transparent; border-radius: 6px; font-size: 14px; cursor: pointer; background: #1677ff; color: #fff; }
.lc-data-view { box-sizing: border-box; padding: 12px; background: #0f172a; color: #e2e8f0; border-radius: 8px; font-size: 12px; }
.lc-data-table { box-sizing: border-box; display: flex; flex-direction: column; gap: 8px; overflow: hidden; background: #fff; }
.lc-data-table table { width: 100%; border-collapse: collapse; color: inherit; font-size: 13px; }
.lc-data-table th, .lc-data-table td { padding: 8px 10px; text-align: left; border: 1px solid rgba(31, 35, 40, 0.16); }
.lc-data-table th { font-weight: 600; background: rgba(31, 35, 40, 0.06); }
.lc-data-table__empty { padding: 12px 0; text-align: center; font-size: 12px; opacity: 0.55; }
.lc-chart { box-sizing: border-box; display: flex; flex-direction: column; gap: 6px; background: #fff; }
.lc-chart__svg { width: 100%; }
.lc-chart__empty { padding: 24px 0; text-align: center; font-size: 12px; opacity: 0.55; }
.lc-chart__grid line { stroke: #e5e7eb; stroke-dasharray: 3 3; }
.lc-chart__grid text, .lc-chart__tick, .lc-chart__value { fill: #9ca3af; font-size: 8px; }
.lc-chart__axis { stroke: #e5e7eb; }
.lc-chart__line { fill: none; stroke: #3b82f6; stroke-width: 2; }
.lc-chart__bars { display: flex; align-items: flex-end; gap: 8px; height: 160px; padding: 6px 2px 0; }
.lc-chart__bar-item { flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: flex-end; gap: 4px; height: 100%; min-width: 0; }
.lc-chart__bar { width: 72%; min-height: 2px; border-radius: 2px 2px 0 0; background: #3b82f6; }
.lc-chart__bar-label { max-width: 100%; font-size: 10px; color: #6b7280; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.lc-chart__slice-text { fill: #fff; font-size: 9px; }
.lc-chart__legend { display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 11px; opacity: 0.8; }
.lc-chart__legend-item { display: inline-flex; align-items: center; gap: 4px; }
.lc-chart__legend-item i { width: 8px; height: 8px; border-radius: 2px; }
.lc-json-view { box-sizing: border-box; display: flex; flex-direction: column; gap: 6px; overflow: auto; font-family: ui-monospace, Consolas, monospace; font-size: 12px; }
.lc-json-view.is-light { background: #f6f8fa; color: #24292f; }
.lc-json-view.is-dark { background: #0f172a; color: #e2e8f0; }
.lc-json-view__head { font-size: 11px; opacity: 0.75; }
.lc-json-view__empty { padding: 8px 0; font-size: 12px; opacity: 0.55; }
.lc-tabs { box-sizing: border-box; display: flex; flex-direction: column; overflow: hidden; background: #fff; }
.lc-tabs__nav { display: flex; flex-wrap: wrap; gap: 4px; border-bottom: 1px solid rgba(31, 35, 40, 0.12); }
.lc-tabs__tab { padding: 7px 12px; border: none; border-bottom: 2px solid transparent; background: transparent; color: inherit; font-size: 13px; cursor: pointer; opacity: 0.7; }
.lc-tabs__tab.is-active { border-bottom-color: #1677ff; color: #1677ff; opacity: 1; }
.lc-tabs__body { flex: 1; padding: 12px 2px 2px; }
.lc-tabs__empty { padding: 16px 0; text-align: center; font-size: 12px; opacity: 0.55; }
.lc-tabs.is-card .lc-tabs__tab { border: 1px solid rgba(31, 35, 40, 0.16); border-bottom: none; border-radius: 6px 6px 0 0; background: rgba(31, 35, 40, 0.04); }
.lc-tabs.is-card .lc-tabs__tab.is-active { background: transparent; }
.lc-image { box-sizing: border-box; display: block; margin: 0; overflow: hidden; min-height: 80px; }
.lc-image__img { display: block; width: 100%; height: 100%; }
.lc-image__placeholder { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; width: 100%; height: 100%; min-height: 80px; color: #8c959f; }
.lc-image__icon { font-size: 22px; line-height: 1; }
.lc-image__text { font-size: 12px; }
.lc-realtime-line { box-sizing: border-box; display: flex; flex-direction: column; gap: 6px; overflow: hidden; }
.lc-realtime-line__head { display: flex; align-items: baseline; justify-content: space-between; font-size: 12px; opacity: 0.85; }
.lc-realtime-line__label { font-size: 11px; opacity: 0.7; }
.lc-realtime-line__current { font-family: ui-monospace, Consolas, monospace; font-size: 16px; font-weight: 600; }
.lc-realtime-line__svg { width: 100%; }
.lc-realtime-line__line { fill: none; stroke: #38bdf8; stroke-width: 2; }
.lc-realtime-line__area { fill: #38bdf8; opacity: 0.12; }
.lc-realtime-line__dot { fill: #38bdf8; }
.lc-realtime-line__empty { padding: 16px 0; text-align: center; font-size: 12px; opacity: 0.55; }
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
