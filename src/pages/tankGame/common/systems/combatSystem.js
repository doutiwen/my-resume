import { defineSystem, PHASE } from '../core/scheduler.js';
import { Input, Tank, Transform, Turret, Weapon } from '../components/index.js';
import { createBullet } from '../factories/index.js';

/** 冷却与开火：只负责生成子弹，伤害结算在 collisionSystem */
export const combatSystem = defineSystem({
  name: 'combat',
  phase: PHASE.SIMULATE,
  order: 50,
  update(world, dt) {
    for (const entity of world.query(Tank, Input, Weapon, Transform, Turret)) {
      const tank = world.get(entity, Tank);
      if (!tank.alive) continue;

      const weapon = world.get(entity, Weapon);
      weapon.cooldown = Math.max(0, weapon.cooldown - dt);

      const input = world.get(entity, Input);
      if (!input.fire || weapon.cooldown > 0) continue;

      const transform = world.get(entity, Transform);
      const turret = world.get(entity, Turret);

      // 开火散布：用世界种子随机数，后续回放可以复现
      const spread = weapon.spread || 0;
      const shotYaw = turret.yaw + (world.random() * 2 - 1) * spread;
      const dirX = Math.sin(shotYaw);
      const dirZ = Math.cos(shotYaw);

      // spawn 是延迟命令，flush 时才真正创建子弹，避免系统迭代中改结构
      world.spawn((w) => {
        createBullet(w, {
          x: transform.x + dirX * 2.6,
          z: transform.z + dirZ * 2.6,
          dirX,
          dirZ,
          owner: entity,
          team: tank.team,
          damage: weapon.damage,
          speed: weapon.bulletSpeed,
        });
      });

      weapon.cooldown = weapon.interval;
      world.events.emit('fire', { entity, team: tank.team });
    }
  },
});
