/**
 * 三档难度配置。
 * 原则：难度不只是改血量和伤害，还要改反应、预判、集火人数和 aggression。
 */
export const DIFFICULTIES = {
  recruit: {
    id: 'recruit',
    label: '新兵',
    desc: '敌人反应慢、火力弱，适合熟悉操作。',
    enemyCount: 4,
    enemy: {
      hp: 0.8,
      speed: 0.9,
      damage: 0.7,
      fireInterval: 1.3,
      spread: 1.6,
      sight: 0.85,
      reaction: 1.5,
      prediction: 0,
      aggression: 0.75,
      maxAttackers: 1,
      thinkInterval: 0.22,
      repathInterval: 0.9,
      preferredRangeScale: 1.2,
      fireRangeScale: 0.95,
      retreatHpScale: 1.3,
      strafeScale: 0.7,
    },
    player: {
      damageTaken: 0.75,
      spawnProtection: 2,
    },
  },

  veteran: {
    id: 'veteran',
    label: '老兵',
    desc: '标准强度，敌人会追击、绕掩体和集火。',
    enemyCount: 6,
    enemy: {
      hp: 1,
      speed: 1,
      damage: 1,
      fireInterval: 1,
      spread: 1,
      sight: 1,
      reaction: 1,
      prediction: 0.5,
      aggression: 1,
      maxAttackers: 2,
      thinkInterval: 0.15,
      repathInterval: 0.6,
      preferredRangeScale: 1,
      fireRangeScale: 1,
      retreatHpScale: 1,
      strafeScale: 1,
    },
    player: {
      damageTaken: 1,
      spawnProtection: 1,
    },
  },

  ace: {
    id: 'ace',
    label: '王牌',
    desc: '敌人反应快、会预判和集火，掩体利用率更高。',
    enemyCount: 10,
    enemy: {
      hp: 1.15,
      speed: 1.05,
      damage: 1.2,
      fireInterval: 0.8,
      spread: 0.6,
      sight: 1.15,
      reaction: 0.7,
      prediction: 1,
      aggression: 1.25,
      maxAttackers: 3,
      thinkInterval: 0.1,
      repathInterval: 0.4,
      preferredRangeScale: 0.85,
      fireRangeScale: 1.05,
      retreatHpScale: 0.8,
      strafeScale: 1.15,
    },
    player: {
      damageTaken: 1.15,
      spawnProtection: 0,
    },
  },
};

export const DIFFICULTY_ORDER = ['recruit', 'veteran', 'ace'];
export const DEFAULT_DIFFICULTY = 'veteran';

export function resolveDifficulty(id = DEFAULT_DIFFICULTY) {
  return DIFFICULTIES[id] ?? DIFFICULTIES[DEFAULT_DIFFICULTY];
}
