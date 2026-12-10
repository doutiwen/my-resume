import { describe, expect, it } from 'vitest';
import { World } from '../core/world.js';
import {
  Collider,
  Health,
  Input,
  Motion,
  Projectile,
  Transform,
  Weapon,
} from '../components/index.js';
import { createTank } from '../factories/index.js';
import { movementSystem } from '../systems/movementSystem.js';
import { collisionSystem } from '../systems/collisionSystem.js';
import { combatSystem } from '../systems/combatSystem.js';
import { CONFIG } from '../config.js';

describe('systems', () => {
  it('坦克移动会被限制在竞技场内', () => {
    const world = new World();
    const entity = createTank(world, { x: 0, z: 0, team: 'player' });
    const transform = world.get(entity, Transform);
    const motion = world.get(entity, Motion);

    motion.vx = 100;
    movementSystem.update(world, 1);

    const limit = CONFIG.arena.halfSize - CONFIG.arena.wallThickness - CONFIG.tank.radius;
    expect(transform.x).toBeCloseTo(limit);
    expect(transform.prevX).toBe(0);
  });

  it('扫掠子弹能命中敌人并触发击杀', () => {
    const world = new World();
    const enemy = createTank(world, { x: 0, z: 0, team: 'enemy' });
    const health = world.get(enemy, Health);
    health.hp = 20;

    const bullet = world.createEntity();
    world.add(bullet, Transform, { x: -1, z: 0, prevX: -1, prevZ: 0 });
    world.add(bullet, Projectile, {
      owner: 999,
      team: 'player',
      damage: 20,
    });
    world.add(bullet, Collider, { radius: 0.1, layer: 'bullet' });

    const bulletTransform = world.get(bullet, Transform);
    bulletTransform.x = 1;

    collisionSystem.update(world);

    expect(health.hp).toBe(0);
    expect(world.events.drain('kill')).toHaveLength(1);

    world.flush();
    expect(world.has(enemy, Transform)).toBe(false);
  });

  it('玩家开火会生成一发子弹', () => {
    const world = new World();
    const player = createTank(world, { x: 0, z: 0, team: 'player' });

    world.get(player, Input).fire = true;
    world.get(player, Weapon).cooldown = 0;

    combatSystem.update(world, 1 / 60);
    world.flush();

    expect(world.query(Projectile)).toHaveLength(1);
  });
});
