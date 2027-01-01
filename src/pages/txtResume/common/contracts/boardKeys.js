/**
 * 构建期烘焙与运行时共享的牌面 key / 文件命名规则
 *
 * 牌面 key 是 assets.boards 与交互元数据之间唯一的标识；
 * 大多数牌面文件名直接为 `${key}.png`，少数固定牌面使用特例映射。
 */
export const BOARD_KEY = Object.freeze({
  entry: 'entry',
  terminal: 'terminal',
  ticket: 'ticket',
  skills: 'skills',
  capabilityMenuEmpty: 'capability-menu-empty',
  capabilityDetailEmpty: 'capability-detail-empty-0',
  metric: (index) => `metric-${index}`,
  station: (entryId) => `station-${entryId}`,
  capabilityMenu: (capabilityId) => `capability-menu-${capabilityId}`,
  capabilityDetail: (capabilityId, page = 0) => `capability-detail-${capabilityId}-${page}`,
});

const SPECIAL_FILES = Object.freeze({
  [BOARD_KEY.entry]: 'entry-board.png',
  [BOARD_KEY.terminal]: 'terminal-board.png',
  [BOARD_KEY.ticket]: 'ticket-sign.png',
  [BOARD_KEY.skills]: 'skills-board.png',
});

export function boardFileForKey(key) {
  return SPECIAL_FILES[key] ?? `${key}.png`;
}
