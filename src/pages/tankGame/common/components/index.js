import { defineComponent } from '../core/component.js';

// 所有组件都是纯数据，字段含义见各自注释

export const Transform = defineComponent('transform', () => ({
  x: 0,
  y: 0,
  z: 0,
  yaw: 0,
  // 上一 tick 的位置/朝向，渲染插值用
  prevX: 0,
  prevY: 0,
  prevZ: 0,
  prevYaw: 0,
}));

export const Motion = defineComponent('motion', () => ({
  vx: 0,
  vz: 0,
  maxSpeed: 0,
  accel: 10,
}));

export const Input = defineComponent('input', () => ({
  // 世界空间移动方向，长度 0~1
  moveX: 0,
  moveZ: 0,
  // 世界空间瞄准点
  aimX: 0,
  aimZ: 1,
  fire: false,
}));

export const Turret = defineComponent('turret', () => ({
  yaw: 0,
  prevYaw: 0,
  turnSpeed: 6,
}));

export const Tank = defineComponent('tank', () => ({
  team: 'enemy', // player | enemy
  alive: true,
}));

export const Health = defineComponent('health', () => ({
  hp: 100,
  maxHp: 100,
  invulnTimer: 0,
}));

export const Weapon = defineComponent('weapon', () => ({
  cooldown: 0,
  interval: 1,
  damage: 20,
  bulletSpeed: 34,
  spread: 0.02,
}));

export const Projectile = defineComponent('projectile', () => ({
  owner: 0,
  team: 'enemy',
  damage: 0,
}));

export const Collider = defineComponent('collider', () => ({
  radius: 1,
  layer: 'tank', // tank | bullet
}));

export const AI = defineComponent('ai', () => ({
  // 兵种/行为配置 ID，行为参数从 ai/archetypes.js、ai/profiles.js 查表
  archetypeId: 'scout',
  profileId: 'harasser',
  state: 'patrol',
  target: 0,
  distance: 0,
  hasLOS: false,
  allowedToFire: false,
  // 难度修正后的感知参数
  sight: 24,
  fov: Math.PI * 0.75,
  reaction: 0.2,
  // 感知记忆
  lastSeenX: 0,
  lastSeenZ: 0,
  lostTimer: 0,
  reactionTimer: 0,
  // 决策计时
  thinkTimer: 0,
  stateTimer: 0,
  repathTimer: 0,
  patrolTimer: 0,
  retreatCooldown: 0,
  // 巡逻与卡住检测
  spawnX: 0,
  spawnZ: 0,
  patrolX: 0,
  patrolZ: 0,
  lastX: 0,
  lastZ: 0,
  stuckTimer: 0,
  strafeDir: 1,
  // A* 路径
  path: [],
  pathIndex: 0,
}));

export const Lifetime = defineComponent('lifetime', () => ({
  ttl: 2,
}));

export const Renderable = defineComponent('renderable', () => ({
  kind: 'tank', // tank | bullet
  color: 0xffffff,
  variant: 'enemy', // enemy | hero
  modelId: '', // 对应 render/models/tankModelDefinitions.js
}));
