import { defineSystem, PHASE } from '../core/scheduler.js';
import { Collider, Health, Projectile, Tank, Transform } from '../components/index.js';
import { CONFIG } from '../config.js';
import { clamp, segmentCircleHit } from '../utils/math.js';
import { resolveCircleAabb, segmentIntersectsAabb } from '../utils/geometry.js';

/**
 * 碰撞系统：
 * 1. 坦克之间做圆形分离，避免叠在一起；
 * 2. 子弹用上一帧到当前帧的线段做扫掠圆检测，避免高速穿透。
 */
export const collisionSystem = defineSystem({
  name: 'collision',
  phase: PHASE.SIMULATE,
  order: 40,
  update(world) {
    separateTanks(world);
    resolveTankObstacles(world);
    hitBullets(world);
  },
});

function separateTanks(world) {
  const tanks = world.query(Tank, Transform, Collider, Health);

  for (let i = 0; i < tanks.length; i++) {
    for (let j = i + 1; j < tanks.length; j++) {
      const entityA = tanks[i];
      const entityB = tanks[j];
      const tankA = world.get(entityA, Tank);
      const tankB = world.get(entityB, Tank);
      if (!tankA.alive || !tankB.alive) continue;

      const transformA = world.get(entityA, Transform);
      const transformB = world.get(entityB, Transform);
      const colliderA = world.get(entityA, Collider);
      const colliderB = world.get(entityB, Collider);

      const dx = transformB.x - transformA.x;
      const dz = transformB.z - transformA.z;
      const minDistance = colliderA.radius + colliderB.radius;
      const distanceSq = dx * dx + dz * dz;
      if (distanceSq >= minDistance * minDistance) continue;

      const distance = Math.sqrt(distanceSq);
      if (distance < 1e-5) continue;

      const push = (minDistance - distance) * 0.5;
      const nx = dx / distance;
      const nz = dz / distance;
      const limitA = CONFIG.arena.halfSize
        - CONFIG.arena.wallThickness
        - colliderA.radius;
      const limitB = CONFIG.arena.halfSize
        - CONFIG.arena.wallThickness
        - colliderB.radius;

      transformA.x = clamp(transformA.x - nx * push, -limitA, limitA);
      transformA.z = clamp(transformA.z - nz * push, -limitA, limitA);
      transformB.x = clamp(transformB.x + nx * push, -limitB, limitB);
      transformB.z = clamp(transformB.z + nz * push, -limitB, limitB);
    }
  }
}

function resolveTankObstacles(world) {
  const tanks = world.query(Tank, Transform, Collider, Health);

  for (const entity of tanks) {
    const tank = world.get(entity, Tank);
    if (!tank.alive) continue;

    const transform = world.get(entity, Transform);
    const collider = world.get(entity, Collider);

    for (const obstacle of CONFIG.arena.obstacles) {
      resolveCircleAabb(transform, collider.radius, obstacle);
    }

    const limit = CONFIG.arena.halfSize
      - CONFIG.arena.wallThickness
      - collider.radius;
    transform.x = clamp(transform.x, -limit, limit);
    transform.z = clamp(transform.z, -limit, limit);
  }
}

function hitBullets(world) {
  const bullets = world.query(Projectile, Transform, Collider);
  const tanks = world.query(Tank, Transform, Collider, Health);
  const bound = CONFIG.arena.halfSize - CONFIG.arena.wallThickness;

  for (const bullet of bullets) {
    const bulletTransform = world.get(bullet, Transform);
    const bulletCollider = world.get(bullet, Collider);
    const projectile = world.get(bullet, Projectile);
    let consumed = false;

    const hitCover = CONFIG.arena.obstacles.some((obstacle) =>
      segmentIntersectsAabb(
        bulletTransform.prevX,
        bulletTransform.prevZ,
        bulletTransform.x,
        bulletTransform.z,
        obstacle,
        bulletCollider.radius,
      ),
    );

    if (hitCover) {
      world.deferDestroy(bullet);
      continue;
    }

    for (const tankEntity of tanks) {
      if (tankEntity === projectile.owner) continue;

      const tank = world.get(tankEntity, Tank);
      if (!tank.alive || tank.team === projectile.team) continue;

      const tankTransform = world.get(tankEntity, Transform);
      const tankCollider = world.get(tankEntity, Collider);
      const hit = segmentCircleHit(
        bulletTransform.prevX,
        bulletTransform.prevZ,
        bulletTransform.x,
        bulletTransform.z,
        tankTransform.x,
        tankTransform.z,
        tankCollider.radius + bulletCollider.radius,
      );
      if (!hit) continue;

      const health = world.get(tankEntity, Health);

      // 出生保护：子弹被护盾吃掉，但不掉血
      if (health.invulnTimer > 0) {
        consumed = true;
        break;
      }

      const damageMultiplier = tank.team === 'player'
        ? (world.meta.difficulty?.player?.damageTaken ?? 1)
        : 1;
      const damage = Math.max(1, Math.round(projectile.damage * damageMultiplier));

      health.hp = Math.max(0, health.hp - damage);
      world.events.emit('damage', {
        entity: tankEntity,
        amount: damage,
        team: tank.team,
      });

      if (health.hp <= 0) {
        tank.alive = false;
        world.events.emit('kill', {
          entity: tankEntity,
          team: tank.team,
          killerTeam: projectile.team,
        });
        world.deferDestroy(tankEntity);
      }

      consumed = true;
      break;
    }

    if (
      consumed ||
      Math.abs(bulletTransform.x) > bound ||
      Math.abs(bulletTransform.z) > bound
    ) {
      world.deferDestroy(bullet);
    }
  }
}
