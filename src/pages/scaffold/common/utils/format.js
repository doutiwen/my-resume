// 界面辅助函数：状态文案、路径缩写、分享链接编解码

// 溯源动作的中文名与颜色标识
export const ACTION_META = {
  create: { label: '创建', tone: 'add' },
  replace: { label: '覆盖', tone: 'mod' },
  merge: { label: '合并', tone: 'accent' },
  patch: { label: '修改', tone: 'accent-2' },
};

export function actionLabel(action) {
  return ACTION_META[action]?.label || action;
}

export function actionTone(action) {
  return ACTION_META[action]?.tone || 'muted';
}

// 体检等级文案
export const LEVEL_META = {
  error: { label: '错误', tone: 'error' },
  warn: { label: '警告', tone: 'warn' },
  info: { label: '提示', tone: 'info' },
};

export function levelLabel(level) {
  return LEVEL_META[level]?.label || level;
}

// 变更状态：新增 / 修改 / 删除
export const STATUS_META = {
  A: { label: '新增', tone: 'add' },
  M: { label: '修改', tone: 'mod' },
  D: { label: '删除', tone: 'del' },
};

export function statusLabel(status) {
  return STATUS_META[status]?.label || status;
}

// 目录名或路径过长时截断
export function shortenPath(path, max = 46) {
  if (!path) return '';
  if (path.length <= max) return path;
  return `…${path.slice(path.length - max + 1)}`;
}

// 文件名（用于标题）
export function baseName(path) {
  if (!path) return '';
  return path.split('/').pop();
}

// 选择编码进 URL：option:value 用逗号分隔
export function serializeSelections(selections) {
  return Object.entries(selections)
    .map(([key, value]) => `${key}:${value}`)
    .join(',');
}

export function parseSelections(text) {
  const result = {};
  String(text || '')
    .split(',')
    .forEach((pair) => {
      const [key, value] = pair.split(':');
      if (key && value) result[key] = value;
    });
  return result;
}

// 从地址栏读取分享链接里的配置
export function readSelectionsFromLocation() {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const raw = params.get('c');
  return raw ? parseSelections(raw) : null;
}

// 把当前配置写回地址栏，便于直接分享
export function writeSelectionsToLocation(selections, presetId) {
  if (typeof window === 'undefined') return;
  const params = new URLSearchParams(window.location.search);
  params.set('c', serializeSelections(selections));
  if (presetId) params.set('preset', presetId);
  else params.delete('preset');
  const url = `${window.location.pathname}?${params.toString()}`;
  window.history.replaceState(null, '', url);
}

// 数字千分位
export function formatNumber(value) {
  return Number(value || 0).toLocaleString('zh-CN');
}
