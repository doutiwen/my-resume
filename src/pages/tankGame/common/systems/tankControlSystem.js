import { defineSystem, PHASE } from '../core/scheduler.js';
import { Health, Input, Motion, Tank, Transform, Turret } from '../components/index.js';
import { CONFIG } from '../config.js';
import { approachAngle } from '../utils/math.js';

/** 把 Input 转换成车体速度/朝向和炮塔朝向 */
export const tankControlSystem = defineSystem({
  name: 'tank-control',
  phase: PHASE.SIMULATE,
  order: 20,
  update(world, dt) {
    for (const entity of world.query(Tank, Input, Motion, Transform, Turret, Health)) {
      const tank = world.get(entity, Tank);
      if (!tank.alive) continue;

      const input = world.get(entity, Input);
      const motion = world.get(entity, Motion);
      const transform = world.get(entity, Transform);
      const turret = world.get(entity, Turret);
      const health = world.get(entity, Health);

      health.invulnTimer = Math.max(0, health.invulnTimer - dt);

      // 在改朝向前记录，渲染层用 prev/current 做最短弧插值
      transform.prevYaw = transform.yaw;
      turret.prevYaw = turret.yaw;

      // 速度做指数逼近，避免坦克瞬间满速/瞬停
      const blend = Math.min(1, motion.accel * dt);
      motion.vx += (input.moveX * motion.maxSpeed - motion.vx) * blend;
      motion.vz += (input.moveZ * motion.maxSpeed - motion.vz) * blend;

      const moveLength = Math.hypot(input.moveX, input.moveZ);
      if (moveLength > 0.01) {
        const targetYaw = Math.atan2(input.moveX, input.moveZ);
        transform.yaw = approachAngle(
          transform.yaw,
          targetYaw,
          CONFIG.tank.hullTurnSpeed * dt,
        );
      }

      const aimYaw = Math.atan2(
        input.aimX - transform.x,
        input.aimZ - transform.z,
      );
      turret.yaw = approachAngle(turret.yaw, aimYaw, turret.turnSpeed * dt);
    }
  },
});
