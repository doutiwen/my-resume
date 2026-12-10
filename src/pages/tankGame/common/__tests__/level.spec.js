import { describe, expect, it } from 'vitest';
import { World } from '../core/world.js';
import { Tank } from '../components/index.js';
import { createPlayer } from '../factories/index.js';
import { resolveDifficulty } from '../difficulty.js';
import { buildLevelDocument } from '../level/levelDocument.js';
import { LevelDirector } from '../level/levelDirector.js';
import { WaveDirector } from '../level/waveDirector.js';

function createWorldWithPlayer() {
  const world = new World();
  const difficulty = resolveDifficulty('veteran');
  world.meta.difficulty = difficulty;
  world.meta.playerEntity = createPlayer(world, { x: 0, z: 10 });
  return { world, difficulty };
}

describe('level orchestration', () => {
  it('关卡文档包含等待、波次和结束阶段', () => {
    const doc = buildLevelDocument(resolveDifficulty('veteran'));

    expect(doc.phases[0].type).toBe('wait');
    expect(doc.phases.some((phase) => phase.type === 'wave')).toBe(true);
    expect(doc.phases[doc.phases.length - 1].type).toBe('end');
  });

  it('LevelDirector 能按 next 推进阶段并完成关卡', () => {
    const { world, difficulty } = createWorldWithPlayer();
    const doc = {
      phases: [
        { id: 'intro', type: 'wait', duration: 1, next: 'end' },
        { id: 'end', type: 'end', result: 'victory' },
      ],
      spawns: { enemies: [] },
    };

    const director = new LevelDirector(doc, difficulty);
    director.start();
    expect(director.currentPhaseId).toBe('intro');

    director.update(world, 1.1);
    expect(director.currentPhaseId).toBe('end');
    expect(director.isComplete()).toBe(true);
  });

  it('WaveDirector 生成敌人并在清空后结束', () => {
    const { world } = createWorldWithPlayer();
    const wave = {
      composition: ['scout'],
      spawns: [0],
      spawnInterval: 0,
    };

    const director = new WaveDirector(wave, [{ x: 0, z: -8, yaw: 0 }]);
    director.start();
    director.update(world, 0);

    const enemies = world.query(Tank).filter((entity) => {
      return world.get(entity, Tank).team === 'enemy';
    });
    expect(enemies).toHaveLength(1);
    expect(director.isCleared()).toBe(false);

    director.onEnemyKilled(enemies[0]);
    expect(director.isCleared()).toBe(true);
  });

  it('波次阶段清空后自动进入结束阶段', () => {
    const { world, difficulty } = createWorldWithPlayer();
    const doc = {
      phases: [
        {
          id: 'wave-1',
          type: 'wave',
          wave: {
            composition: ['scout'],
            spawns: [0],
            spawnInterval: 0,
          },
          next: 'end',
        },
        { id: 'end', type: 'end', result: 'victory' },
      ],
      spawns: { enemies: [{ x: 0, z: -8, yaw: 0 }] },
    };

    const director = new LevelDirector(doc, difficulty);
    director.start();
    director.update(world, 0);

    const enemy = world.query(Tank).find((entity) => {
      return world.get(entity, Tank).team === 'enemy';
    });
    expect(enemy).toBeTruthy();

    director.onEnemyKilled(enemy);
    director.update(world, 0);

    expect(director.isComplete()).toBe(true);
  });
});
