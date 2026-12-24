// 数据源与表单提交的请求实现：超时、状态码、内容类型与请求体
export function createRequest({ timeout = 8000 } = {}) {
  return async function request({ url, method = 'GET', body, params, headers } = {}) {
    let target = String(url || '');
    if (params && typeof params === 'object') {
      const query = new URLSearchParams(params).toString();
      if (query) target += `${target.includes('?') ? '&' : '?'}${query}`;
    }

    const init = { method: method || 'GET' };
    if (body != null) {
      init.body = typeof body === 'string' ? body : JSON.stringify(body);
      init.headers = { 'Content-Type': 'application/json', ...(headers || {}) };
    } else if (headers) {
      init.headers = headers;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    init.signal = controller.signal;

    try {
      const response = await fetch(target, init);
      if (!response.ok) throw new Error(`请求失败 HTTP ${response.status}`);
      const type = response.headers.get('content-type') || '';
      const text = await response.text();
      if (type.includes('json')) {
        try {
          return JSON.parse(text);
        } catch {
          throw new Error('返回内容不是合法 JSON');
        }
      }
      // 单页应用对未知路径会回落到 HTML，这种情况按接口错误处理
      if (type.includes('html')) throw new Error('接口返回了 HTML，可能地址不存在');
      return text;
    } catch (error) {
      if (error.name === 'AbortError') throw new Error(`请求超时（${timeout / 1000}s）`);
      throw error;
    } finally {
      clearTimeout(timer);
    }
  };
}
