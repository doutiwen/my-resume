import {
  AI,
  Collider,
  Health,
  Input,
  Lifetime,
  Motion,
  Projectile,
  Renderable,
  Tank,
  Transform,
  Turret,
  Weapon,
} from '../components/index.js';
import { CONFIG } from '../config.js';
import { ENEMY_ARCHETYPES } from '../ai/archetypes.js';
import { DEFAULT_DIFFICULTY, resolveDifficulty } from '../difficulty.js';

/** 玩家坦克 */
export function createPlayer(world, { x, z, yaw = 0 }) {
  const difficulty = world.meta.difficulty ?? resolveDifficulty(DEFAULT_DIFFICULTY);
  const entity = world.createEntity();
  const aimX = x + Math.sin(yaw) * 10;
  const aimZ = z + Math.cos(yaw) * 10;

  world.add(entity, Transform, { x, z, yaw, prevX: x, prevZ: z, prevYaw: yaw });
  world.add(entity, Motion, {
    maxSpeed: CONFIG.tank.playerSpeed,
    accel: CONFIG.tank.accel,
  });
  world.add(entity, Input, { aimX, aimZ });
  world.add(entity, Turret, {
    yaw,
    prevYaw: yaw,
    turnSpeed: CONFIG.tank.turretTurnSpeed,
  });
  world.add(entity, Tank, { team: 'player' });
  world.add(entity, Health, {
    hp: CONFIG.tank.maxHp,
    maxHp: CONFIG.tank.maxHp,
    invulnTimer: difficulty.player.spawnProtection,
  });
  world.add(entity, Weapon, {
    cooldown: 0,
    interval: CONFIG.weapon.playerInterval,
    damage: CONFIG.weapon.damage,
    bulletSpeed: CONFIG.weapon.bulletSpeed,
    spread: CONFIG.weapon.playerSpread,
  });
  world.add(entity, Collider, { radius: CONFIG.tank.radius, layer: 'tank' });
  world.add(entity, Renderable, {
    kind: 'tank',
    color: CONFIG.render.player,
    variant: 'hero',
    modelId: 'hero',
  });

  return entity;
}

/** 敌方坦克：数值、武器、感知、行为全部来自兵种配置 */
export function createEnemy(world, archetypeId, { x, z, yaw = 0 }) {
  const archetype = ENEMY_ARCHETYPES[archetypeId] ?? ENEMY_ARCHETYPES.scout;
  const difficulty = world.meta.difficulty ?? resolveDifficulty(DEFAULT_DIFFICULTY);
  const mods = difficulty.enemy;
  const entity = world.createEntity();
  const aimX = x + Math.sin(yaw) * 10;
  const aimZ = z + Math.cos(yaw) * 10;

  const hp = Math.max(1, Math.round(archetype.hp * mods.hp));

  world.add(entity, Transform, { x, z, yaw, prevX: x, prevZ: z, prevYaw: yaw });
  world.add(entity, Motion, {
    maxSpeed: archetype.speed * mods.speed,
    accel: archetype.accel,
  });
  world.add(entity, Input, { aimX, aimZ });
  world.add(entity, Turret, {
    yaw,
    prevYaw: yaw,
    turnSpeed: CONFIG.tank.turretTurnSpeed,
  });
  world.add(entity, Tank, { team: 'enemy' });
  world.add(entity, Health, { hp, maxHp: hp });
  world.add(entity, Weapon, {
    cooldown: 0,
    interval: archetype.weapon.interval * mods.fireInterval,
    damage: archetype.weapon.damage * mods.damage,
    bulletSpeed: archetype.weapon.bulletSpeed,
    spread: archetype.weapon.spread * mods.spread,
  });
  world.add(entity, Collider, { radius: archetype.radius, layer: 'tank' });
  world.add(entity, Renderable, {
    kind: 'tank',
    color: archetype.color,
    variant: 'enemy',
    modelId: archetype.id,
  });
  world.add(entity, AI, {
    archetypeId: archetype.id,
    profileId: archetype.behavior,
    state: 'patrol',
    sight: archetype.perception.sight * mods.sight,
    fov: archetype.perception.fov,
    reaction: archetype.perception.reaction * mods.reaction,
    spawnX: x,
    spawnZ: z,
    patrolX: x,
    patrolZ: z,
    lastSeenX: x,
    lastSeenZ: z,
    lastX: x,
    lastZ: z,
    strafeDir: world.random() < 0.5 ? 1 : -1,
    thinkTimer: world.random() * mods.thinkInterval,
    repathTimer: world.random() * mods.repathInterval,
  });

  return entity;
}

/**
 * 通用入口，保留给测试和旧调用。
 * 玩家走 createPlayer，敌人默认侦察车或显式传入兵种。
 */
export function createTank(
  world,
  { x, z, yaw = 0, team = 'enemy', archetypeId = 'scout' },
) {
  if (team === 'player') return createPlayer(world, { x, z, yaw });
  return createEnemy(world, archetypeId, { x, z, yaw });
}

/** 创建子弹；位置在炮口，速度方向来自炮塔朝向 */
export function createBullet(world, { x, z, dirX, dirZ, owner, team, damage, speed }) {
  const entity = world.createEntity();

  world.add(entity, Transform, { x, z, prevX: x, prevZ: z });
  world.add(entity, Motion, { vx: dirX * speed, vz: dirZ * speed });
  world.add(entity, Projectile, { owner, team, damage });
  world.add(entity, Collider, {
    radius: CONFIG.weapon.bulletRadius,
    layer: 'bullet',
  });
  world.add(entity, Lifetime, { ttl: CONFIG.weapon.bulletTtl });
  world.add(entity, Renderable, { kind: 'bullet', color: CONFIG.render.bullet });

  return entity;
}


