// 数据源请求实现：超时、状态码与内容类型校验
export function createRequest({ timeout = 8000 } = {}) {
  return async function request({ url, method = 'GET' }) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const response = await fetch(url, { method, signal: controller.signal });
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
