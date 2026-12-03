// 消息通道命名空间：page:<name> 全局，container:<节点id>:<name> 限定子树
const CONTAINER_PATTERN = /^container:([^:]+):(.+)$/;
const PAGE_PATTERN = /^page:(.+)$/;

/**
 * 解析通道
 * 兼容旧写法：不带前缀的通道按 page 作用域处理
 */
export function normalizeChannel(channel) {
  const raw = String(channel || '').trim();
  if (!raw) {
    return { valid: false, scope: 'page', containerId: '', name: '', full: '' };
  }

  const container = raw.match(CONTAINER_PATTERN);
  if (container) {
    return {
      valid: true,
      scope: 'container',
      containerId: container[1],
      name: container[2],
      full: raw,
    };
  }

  const page = raw.match(PAGE_PATTERN);
  if (page) {
    return { valid: true, scope: 'page', containerId: '', name: page[1], full: raw };
  }

  // 旧写法：裸通道名等价于 page 作用域
  return { valid: true, scope: 'page', containerId: '', name: raw, full: raw };
}

/**
 * 订阅键集合
 * page 作用域同时兼容 `name` 与 `page:name` 两种绑定写法
 */
export function channelKeys(channel) {
  const info = normalizeChannel(channel);
  if (!info.valid) return [];
  if (info.scope === 'container') return [info.full];
  return Array.from(new Set([info.name, `page:${info.name}`]));
}

// 由结构化字段拼出通道字符串
export function composeChannel({ scope = 'page', containerId = '', name = '' } = {}) {
  const trimmed = String(name || '').trim();
  if (!trimmed) return '';
  if (scope === 'container') {
    const id = String(containerId || '').trim();
    if (!id) return '';
    return `container:${id}:${trimmed}`;
  }
  return `page:${trimmed}`;
}
