import { defineSystem, PHASE } from '../core/scheduler.js';

/** 每帧推进关卡导演：阶段计时、刷怪、胜负状态 */
export const levelSystem = defineSystem({
  name: 'level',
  phase: PHASE.SIMULATE,
  order: 5,
  update(world, dt) {
    world.meta.level?.update(world, dt);
  },
});
