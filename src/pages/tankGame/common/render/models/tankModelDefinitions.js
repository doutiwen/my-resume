/**
 * 坦克模型定义。
 *
 * GLB 接入契约：
 * - 1 单位 = 1 米，原点在车体底部中心，车头朝 +Z。
 * - 节点命名建议：turret、barrel、muzzle。
 * - 碰撞体仍然由 ECS 的 Collider 提供，不使用模型网格做碰撞。
 * - url 为空时使用 fallback 程序化模型；填入 GLB 路径后自动切换。
 */
export const TANK_MODEL_DEFINITIONS = {
  hero: {
    id: 'hero',
    // 例：'/models/tank/hero.glb'
    url: null,
    scale: 1,
    rotationY: 0,
    nodes: {
      turret: 'turret',
      barrel: 'barrel',
      muzzle: 'muzzle',
    },
    fallback: 'hero',
  },

  scout: {
    id: 'scout',
    url: null,
    scale: 1,
    rotationY: 0,
    nodes: {
      turret: 'turret',
      barrel: 'barrel',
    },
    fallback: 'enemy',
  },

  heavy: {
    id: 'heavy',
    url: null,
    scale: 1,
    rotationY: 0,
    nodes: {
      turret: 'turret',
      barrel: 'barrel',
    },
    fallback: 'enemy',
  },

  sniper: {
    id: 'sniper',
    url: null,
    scale: 1,
    rotationY: 0,
    nodes: {
      turret: 'turret',
      barrel: 'barrel',
    },
    fallback: 'enemy',
  },
};
