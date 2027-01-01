/**
 * 3D 交互动作协议与世界站点类型
 *
 * 场景、站点牌点击层与页面 HUD 共用这些常量，避免字符串在多处硬编码。
 */
export const ACTION = Object.freeze({
  print: 'print',
  openLink: 'open-link',
  capabilitySelect: 'capability-select',
  capabilityPage: 'capability-page',
});

export const STOP_KIND = Object.freeze({
  entry: 'entry',
  station: 'station',
  capability: 'capability',
  skills: 'skills',
  terminal: 'terminal',
});

export const NAV_STOP_KINDS = Object.freeze(Object.values(STOP_KIND));
