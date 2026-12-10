import { describe, expect, it } from 'vitest';
import { World } from '../core/world.js';
import { defineComponent } from '../core/component.js';

const Position = defineComponent('test-position', () => ({ x: 0 }));
const Velocity = defineComponent('test-velocity', () => ({ vx: 0 }));

describe('World', () => {
  it('query 缓存会在结构变化后失效', () => {
    const world = new World();
    const entity = world.createEntity();

    world.add(entity, Position);
    expect(world.query(Position, Velocity)).toHaveLength(0);

    world.add(entity, Velocity);
    expect(world.query(Position, Velocity)).toEqual([entity]);

    world.remove(entity, Velocity);
    expect(world.query(Position, Velocity)).toHaveLength(0);
  });

  it('spawn / deferDestroy 延迟到 flush 执行', () => {
    const world = new World();

    world.spawn((w) => {
      const entity = w.createEntity();
      w.add(entity, Position);
    });
    expect(world.query(Position)).toHaveLength(0);

    world.flush();
    expect(world.query(Position)).toHaveLength(1);

    const [entity] = world.query(Position);
    world.deferDestroy(entity);
    expect(world.query(Position)).toHaveLength(1);

    world.flush();
    expect(world.query(Position)).toHaveLength(0);
  });

  it('reset 清空实体、组件和事件', () => {
    const world = new World();
    const entity = world.createEntity();
    world.add(entity, Position);
    world.events.emit('test', { ok: true });

    world.reset();

    expect(world.entityCount).toBe(0);
    expect(world.query(Position)).toHaveLength(0);
    expect(world.events.drain('test')).toHaveLength(0);
  });
});
