import { defineSystem, PHASE } from '../core/scheduler.js';
import { Projectile, Renderable, Tank, Transform, Turret } from '../components/index.js';

/** 把 ECS 的 Transform 同步到 Three 的 Object3D，用 alpha 做渲染插值 */
export function createRenderSyncSystem(renderer) {
  return defineSystem({
    name: 'render-sync',
    phase: PHASE.RENDER,
    order: 0,
    update(world, alpha) {
      renderer.beginSync();

      for (const entity of world.query(Transform, Renderable, Tank)) {
        const transform = world.get(entity, Transform);
        const turret = world.get(entity, Turret);
        const renderable = world.get(entity, Renderable);
        renderer.syncTank(
          entity,
          transform,
          turret,
          alpha,
          renderable.color,
          renderable.variant,
          renderable.modelId,
        );
      }

      for (const entity of world.query(Transform, Renderable, Projectile)) {
        const transform = world.get(entity, Transform);
        const renderable = world.get(entity, Renderable);
        renderer.syncBullet(entity, transform, alpha, renderable.color);
      }

      renderer.endSync();
    },
  });
}
