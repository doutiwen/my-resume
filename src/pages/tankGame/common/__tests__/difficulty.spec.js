import { describe, expect, it } from 'vitest';
import { World } from '../core/world.js';
import { AI, Health, Weapon } from '../components/index.js';
import { createEnemy } from '../factories/index.js';
import { resolveProfile } from '../ai/profiles.js';
import { buildLevelDocument } from '../level/levelDocument.js';
import { loadLevel } from '../level/levelLoader.js';
import {
  DEFAULT_DIFFICULTY,
  resolveDifficulty,
} from '../difficulty.js';

describe('difficulty', () => {
  it('未知难度回退到默认老兵', () => {
    expect(resolveDifficulty('missing').id).toBe(DEFAULT_DIFFICULTY);
  });

  it('新兵会降低重坦的血量、伤害并拉长开火间隔', () => {
    const world = new World();
    world.meta.difficulty = resolveDifficulty('recruit');
    const entity = createEnemy(world, 'heavy', { x: 0, z: 0 });

    const health = world.get(entity, Health);
    const weapon = world.get(entity, Weapon);
    const ai = world.get(entity, AI);

    expect(health.hp).toBe(144);
    expect(weapon.damage).toBeCloseTo(21);
    expect(weapon.interval).toBeCloseTo(1.95);
    expect(ai.sight).toBeCloseTo(20.4);
    expect(ai.reaction).toBeCloseTo(0.525);
  });

  it('不同难度的关卡文档生成不同数量的敌人', () => {
    const counts = {};

    for (const id of ['recruit', 'veteran', 'ace']) {
      const difficulty = resolveDifficulty(id);
      const doc = buildLevelDocument(difficulty);
      counts[id] = doc.phases
        .filter((phase) => phase.type === 'wave')
        .reduce((total, phase) => total + phase.wave.composition.length, 0);
    }

    expect(counts).toEqual({
      recruit: 4,
      veteran: 6,
      ace: 10,
    });
  });

  it('新兵会给玩家出生保护', () => {
    const world = new World();
    const difficulty = resolveDifficulty('recruit');
    world.meta.difficulty = difficulty;
    const doc = buildLevelDocument(difficulty);
    loadLevel(world, doc, difficulty);

    const player = world.meta.playerEntity;
    const health = world.get(player, Health);
    expect(health.invulnTimer).toBe(2);
  });

  it('难度会缩放行为模式的射程与撤退阈值', () => {
    const recruit = resolveProfile('harasser', resolveDifficulty('recruit'));
    const ace = resolveProfile('harasser', resolveDifficulty('ace'));

    expect(recruit.preferredRange).toBeGreaterThan(ace.preferredRange);
    expect(recruit.fireRange).toBeLessThan(ace.fireRange);
    expect(recruit.retreatHp).toBeGreaterThan(ace.retreatHp);
  });
});
