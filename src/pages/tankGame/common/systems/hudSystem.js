import { defineSystem, PHASE } from '../core/scheduler.js';
import { Health, Tank } from '../components/index.js';
import { CONFIG } from '../config.js';

/** 读取 HUD 数据；Game 在暂停/结束时也会直接调用 */
export function readHud(world) {
  const player = world.meta.playerEntity;
  let hp = 0;
  let maxHp = CONFIG.tank.maxHp;
  let invuln = 0;

  if (player && world.has(player, Health)) {
    const health = world.get(player, Health);
    hp = health.hp;
    maxHp = health.maxHp;
    invuln = health.invulnTimer;
  }

  let enemies = 0;
  for (const entity of world.query(Tank, Health)) {
    const tank = world.get(entity, Tank);
    if (tank.team === 'enemy' && tank.alive) enemies++;
  }

  const level = world.meta.level?.getHud?.() ?? {
    phase: '',
    wave: '0/0',
    waveNumber: 0,
    waveTotal: 0,
  };

  return {
    hp,
    maxHp,
    enemies,
    score: world.meta.score || 0,
    invuln,
    ...level,
  };
}

/** HUD 以 10Hz 推送，避免每帧触发 Vue 响应式更新 */
export function createHudSystem(onHud) {
  let elapsed = 0;

  return defineSystem({
    name: 'hud',
    phase: PHASE.RENDER,
    order: 10,
    update(world, alpha, frameTime) {
      elapsed += frameTime;
      if (elapsed < 0.1) return;
      elapsed = 0;
      onHud?.(readHud(world));
    },
  });
}
