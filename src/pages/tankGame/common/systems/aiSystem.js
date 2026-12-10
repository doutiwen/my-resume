import { defineSystem, PHASE } from '../core/scheduler.js';
import {
  AI,
  Health,
  Input,
  Motion,
  Tank,
  Transform,
  Turret,
  Weapon,
} from '../components/index.js';
import { CONFIG } from '../config.js';
import { resolveProfile } from '../ai/profiles.js';
import { updatePerception } from '../ai/perception.js';
import { updateAIState } from '../ai/fsm.js';
import { updateSteering } from '../ai/steering.js';
import { buildNavGrid, findPath } from '../ai/pathfinding.js';
import { DEFAULT_DIFFICULTY, resolveDifficulty } from '../difficulty.js';
import { wrapAngle } from '../utils/math.js';

let navGrid = null;

function getNavGrid() {
  if (!navGrid) navGrid = buildNavGrid();
  return navGrid;
}

/**
 * AI 总调度：
 * - think 间隔内更新感知、状态和路径；
 * - 每个 tick 都执行 Steering 和瞄准，保证移动/炮塔平滑；
 * - 只写 Input 组件，不直接碰 Transform、子弹和动画。
 */
export const aiSystem = defineSystem({
  name: 'ai',
  phase: PHASE.SIMULATE,
  order: 10,
  update(world, dt) {
    const difficulty = world.meta.difficulty ?? resolveDifficulty(DEFAULT_DIFFICULTY);
    const player = world.meta.playerEntity;
    const playerAlive = player
      && world.has(player, Transform)
      && world.has(player, Health);
    const playerTransform = playerAlive ? world.get(player, Transform) : null;
    const playerHealth = playerAlive ? world.get(player, Health) : null;
    const playerMotion = playerAlive && world.has(player, Motion)
      ? world.get(player, Motion)
      : null;
    const allowedToFire = computeAttackers(world, difficulty);

    for (const entity of world.query(
      AI,
      Tank,
      Input,
      Transform,
      Health,
      Weapon,
      Motion,
      Turret,
    )) {
      const tank = world.get(entity, Tank);
      if (tank.team !== 'enemy' || !tank.alive) continue;

      const health = world.get(entity, Health);
      if (health.hp <= 0) continue;

      const ai = world.get(entity, AI);
      ai.target = player;
      ai.allowedToFire = allowedToFire.has(entity);

      const profile = resolveProfile(ai.profileId, difficulty);
      const input = world.get(entity, Input);
      const transform = world.get(entity, Transform);
      const weapon = world.get(entity, Weapon);
      const turret = world.get(entity, Turret);

      ai.stateTimer += dt;
      ai.thinkTimer -= dt;
      ai.repathTimer -= dt;
      ai.patrolTimer = Math.max(0, ai.patrolTimer - dt);
      ai.reactionTimer = Math.max(0, ai.reactionTimer - dt);
      ai.retreatCooldown = Math.max(0, ai.retreatCooldown - dt);

      if (ai.thinkTimer <= 0) {
        const thinkDt = difficulty.enemy.thinkInterval;
        ai.thinkTimer = thinkDt;

        updatePerception(
          ai,
          transform,
          turret,
          playerTransform,
          playerAlive && playerHealth.hp > 0,
          thinkDt,
        );
        updateAIState(ai, profile, health, transform);
        updateStuck(ai, transform, input, thinkDt);
        updatePath(
          ai,
          transform,
          playerTransform,
          playerAlive,
          difficulty.enemy.repathInterval,
        );
      }

      if (!playerAlive || playerHealth.hp <= 0) {
        input.moveX = 0;
        input.moveZ = 0;
        input.fire = false;
        continue;
      }

      updateSteering(
        world,
        entity,
        ai,
        profile,
        transform,
        playerTransform,
        playerAlive,
      );
      updateAim(
        ai,
        profile,
        input,
        transform,
        turret,
        weapon,
        playerTransform,
        playerMotion,
        playerAlive,
        difficulty.enemy.prediction,
      );

      if (!ai.allowedToFire) input.fire = false;
    }
  },
});

/** 难度决定同时允许几辆敌人开火，其余敌人继续走位但压枪 */
function computeAttackers(world, difficulty) {
  const candidates = [];

  for (const entity of world.query(AI, Tank, Health, Transform)) {
    const tank = world.get(entity, Tank);
    if (tank.team !== 'enemy' || !tank.alive) continue;

    const health = world.get(entity, Health);
    if (health.hp <= 0) continue;

    const ai = world.get(entity, AI);
    if (!ai.hasLOS) continue;

    const profile = resolveProfile(ai.profileId, difficulty);
    if (ai.distance <= profile.fireRange) {
      candidates.push({ entity, distance: ai.distance });
    }
  }

  candidates.sort((a, b) => a.distance - b.distance);
  return new Set(
    candidates
      .slice(0, difficulty.enemy.maxAttackers)
      .map((candidate) => candidate.entity),
  );
}

function updateStuck(ai, transform, input, thinkDt) {
  const moved = Math.hypot(transform.x - ai.lastX, transform.z - ai.lastZ);
  const wantsMove = Math.hypot(input.moveX, input.moveZ) > 0.2;

  if (wantsMove && moved < 0.15) ai.stuckTimer += thinkDt;
  else ai.stuckTimer = 0;

  ai.lastX = transform.x;
  ai.lastZ = transform.z;

  if (ai.stuckTimer > CONFIG.ai.stuckLimit) {
    ai.stuckTimer = 0;
    ai.repathTimer = 0;
    ai.path = [];
    ai.pathIndex = 0;
    ai.strafeDir *= -1;
  }
}

function updatePath(ai, transform, playerTransform, playerAlive, repathInterval) {
  if (!playerAlive) {
    ai.path = [];
    ai.pathIndex = 0;
    return;
  }

  const needsPath =
    ai.state === 'search'
    || ai.state === 'patrol'
    || (ai.state === 'chase' && !ai.hasLOS);

  if (!needsPath) {
    ai.path = [];
    ai.pathIndex = 0;
    return;
  }

  if (ai.repathTimer > 0) return;

  let targetX = ai.lastSeenX;
  let targetZ = ai.lastSeenZ;

  if (ai.state === 'patrol') {
    targetX = ai.patrolX;
    targetZ = ai.patrolZ;
  } else if (ai.state === 'chase' && ai.hasLOS) {
    targetX = playerTransform.x;
    targetZ = playerTransform.z;
  }

  ai.path = findPath(
    getNavGrid(),
    transform.x,
    transform.z,
    targetX,
    targetZ,
  );
  ai.pathIndex = 0;
  ai.repathTimer = repathInterval + Math.abs(ai.spawnX) * 0.001;
}

function updateAim(
  ai,
  profile,
  input,
  transform,
  turret,
  weapon,
  playerTransform,
  playerMotion,
  playerAlive,
  prediction,
) {
  if (!playerAlive) {
    input.fire = false;
    return;
  }

  let aimX = ai.lastSeenX;
  let aimZ = ai.lastSeenZ;

  if (ai.hasLOS && playerTransform) {
    const dx = playerTransform.x - transform.x;
    const dz = playerTransform.z - transform.z;
    const distance = Math.hypot(dx, dz) || 1;
    const travelTime = distance / Math.max(1, weapon.bulletSpeed);

    // 难度决定预判强度：新兵 0，老兵 0.5，王牌 1。
    // 实际散布由 combatSystem 按 weapon.spread 施加，这里保持瞄准稳定。
    const lead = travelTime * prediction;
    aimX = playerTransform.x + (playerMotion?.vx ?? 0) * lead;
    aimZ = playerTransform.z + (playerMotion?.vz ?? 0) * lead;
  }

  input.aimX = aimX;
  input.aimZ = aimZ;

  const aimYaw = Math.atan2(aimX - transform.x, aimZ - transform.z);
  const angleError = Math.abs(wrapAngle(aimYaw - turret.yaw));

  input.fire = ai.hasLOS
    && ai.distance <= profile.fireRange
    && ai.reactionTimer <= 0
    && angleError <= CONFIG.ai.fireAngle;
}
