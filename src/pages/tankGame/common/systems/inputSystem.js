import { defineSystem, PHASE } from '../core/scheduler.js';
import { Input } from '../components/index.js';

/**
 * 把键鼠快照转换成玩家坦克的世界空间移动/瞄准输入。
 * 相机相关的投影逻辑放在 GameRenderer 里，系统本身不依赖 three。
 */
export function createInputSystem({ adapter, view }) {
  return defineSystem({
    name: 'input',
    phase: PHASE.SIMULATE,
    order: 0,
    update(world) {
      const player = world.meta.playerEntity;
      if (!player || !world.has(player, Input)) return;

      const input = world.get(player, Input);
      const state = adapter.getState();
      const basis = view.getMoveBasis();

      let moveX = basis.rightX * state.right + basis.forwardX * state.forward;
      let moveZ = basis.rightZ * state.right + basis.forwardZ * state.forward;
      const length = Math.hypot(moveX, moveZ);
      if (length > 1) {
        moveX /= length;
        moveZ /= length;
      }

      input.moveX = moveX;
      input.moveZ = moveZ;

      const aim = view.screenToGround(state.ndcX, state.ndcY, 1.2);
      if (aim) {
        input.aimX = aim.x;
        input.aimZ = aim.z;
      }

      input.fire = state.fire;
    },
  });
}
