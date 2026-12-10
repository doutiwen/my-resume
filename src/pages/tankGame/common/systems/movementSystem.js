import { defineSystem, PHASE } from '../core/scheduler.js';
import { Collider, Motion, Tank, Transform } from '../components/index.js';
import { CONFIG } from '../config.js';
import { clamp } from '../utils/math.js';

/** 积分所有带 Transform + Motion 的实体；只有坦克会被限制在竞技场内 */
export const movementSystem = defineSystem({
  name: 'movement',
  phase: PHASE.SIMULATE,
  order: 30,
  update(world, dt) {
    for (const entity of world.query(Transform, Motion)) {
      const transform = world.get(entity, Transform);
      const motion = world.get(entity, Motion);

      transform.prevX = transform.x;
      transform.prevY = transform.y;
      transform.prevZ = transform.z;

      transform.x += motion.vx * dt;
      transform.z += motion.vz * dt;

      if (world.has(entity, Tank)) {
        const collider = world.get(entity, Collider);
        const radius = collider?.radius ?? CONFIG.tank.radius;
        const limit = CONFIG.arena.halfSize - CONFIG.arena.wallThickness - radius;
        transform.x = clamp(transform.x, -limit, limit);
        transform.z = clamp(transform.z, -limit, limit);
      }
    }
  },
});
