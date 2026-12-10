/**
 * 敌方兵种数据。
 * 兵种只描述数值、武器、感知和行为配置，不写行为代码。
 */
export const ENEMY_ARCHETYPES = {
  scout: {
    id: 'scout',
    name: '侦察车',
    color: 0xffa24d,
    hp: 70,
    speed: 11,
    accel: 14,
    radius: 1.1,
    score: 100,
    weapon: {
      damage: 10,
      interval: 0.45,
      bulletSpeed: 40,
      spread: 0.09,
    },
    behavior: 'harasser',
    perception: {
      sight: 28,
      fov: Math.PI * 0.85,
      reaction: 0.12,
    },
  },

  heavy: {
    id: 'heavy',
    name: '重坦',
    color: 0xff5d5d,
    hp: 180,
    speed: 5.5,
    accel: 7,
    radius: 1.55,
    score: 200,
    weapon: {
      damage: 30,
      interval: 1.5,
      bulletSpeed: 26,
      spread: 0.03,
    },
    behavior: 'anchor',
    perception: {
      sight: 24,
      fov: Math.PI * 0.75,
      reaction: 0.35,
    },
  },

  sniper: {
    id: 'sniper',
    name: '狙击车',
    color: 0xc084fc,
    hp: 80,
    speed: 7,
    accel: 9,
    radius: 1.2,
    score: 150,
    weapon: {
      damage: 42,
      interval: 2.1,
      bulletSpeed: 62,
      spread: 0.012,
    },
    behavior: 'ambusher',
    perception: {
      sight: 42,
      fov: Math.PI * 0.5,
      reaction: 0.4,
    },
  },
};

export const ENEMY_ARCHETYPE_IDS = Object.keys(ENEMY_ARCHETYPES);
