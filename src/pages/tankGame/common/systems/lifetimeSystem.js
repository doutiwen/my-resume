import { defineSystem, PHASE } from '../core/scheduler.js';
import { Lifetime } from '../components/index.js';

/** 生命周期：子弹/特效的 ttl 归零后延迟销毁 */
export const lifetimeSystem = defineSystem({
  name: 'lifetime',
  phase: PHASE.SIMULATE,
  order: 60,
  update(world, dt) {
    for (const entity of world.query(Lifetime)) {
      const lifetime = world.get(entity, Lifetime);
      lifetime.ttl -= dt;
      if (lifetime.ttl <= 0) world.deferDestroy(entity);
    }
  },
});
