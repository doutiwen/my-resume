import { createPlayer } from '../factories/index.js';
import { LevelDirector } from './levelDirector.js';

/**
 * 把 LevelDocument 装载进 World：
 * - 创建玩家
 * - 创建 LevelDirector 并写入 world.meta.level
 * - 后续由 levelSystem 每帧推进
 */
export function loadLevel(world, doc, difficulty) {
  const player = createPlayer(world, doc.spawns.player);
  world.meta.playerEntity = player;

  const director = new LevelDirector(doc, difficulty);
  world.meta.level = director;
  director.start();

  return director;
}
