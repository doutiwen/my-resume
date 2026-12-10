import { AI, Health, Transform } from '../components/index.js';
import { createEnemy } from '../factories/index.js';

/**
 * 波次导演：负责按间隔生成敌人，并追踪本波是否清空。
 * 它不关心关卡阶段，只负责“这一波怎么刷”。
 */
export class WaveDirector {
  constructor(wave, spawns = []) {
    this.wave = wave;
    this.spawns = spawns;
    this.entries = (wave.composition ?? []).map((archetypeId, index) => ({
      archetypeId,
      spawnIndex: wave.spawns?.[index] ?? index,
    }));
    this.total = this.entries.length;
    this.index = 0;
    this.spawned = 0;
    this.timer = wave.startDelay ?? 0;
    this.spawnInterval = wave.spawnInterval ?? 0.35;
    this.active = false;
    this.alive = new Set();
  }

  start() {
    this.active = true;
    this.timer = this.wave.startDelay ?? 0;
  }

  update(world, dt) {
    if (!this.active) return;

    this.timer -= dt;

    while (this.index < this.entries.length && this.timer <= 0) {
      const entry = this.entries[this.index];
      const spawn = this.spawns[entry.spawnIndex]
        ?? this.spawns[0]
        ?? { x: 0, z: 0, yaw: 0 };
      const entity = createEnemy(world, entry.archetypeId, spawn);

      // 开局让敌人朝玩家推进；后续行为交给 aiSystem
      const player = world.meta.playerEntity;
      if (player && world.has(player, Transform)) {
        const playerTransform = world.get(player, Transform);
        const ai = world.get(entity, AI);
        ai.lastSeenX = playerTransform.x;
        ai.lastSeenZ = playerTransform.z;
        ai.state = 'chase';
        ai.thinkTimer = 0;
      }

      this.alive.add(entity);
      this.index++;
      this.spawned++;
      this.timer += this.spawnInterval;
    }

    for (const entity of this.alive) {
      if (!world.has(entity, Health) || world.get(entity, Health).hp <= 0) {
        this.alive.delete(entity);
      }
    }
  }

  onEnemyKilled(entity) {
    this.alive.delete(entity);
  }

  isCleared() {
    return this.active
      && this.index >= this.entries.length
      && this.alive.size === 0;
  }

  getDebugState() {
    return {
      active: this.active,
      spawned: this.spawned,
      total: this.total,
      remaining: Math.max(0, this.total - this.index),
      alive: this.alive.size,
    };
  }
}
