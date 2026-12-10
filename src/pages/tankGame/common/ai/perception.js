import { CONFIG } from '../config.js';
import { segmentBlocked } from '../utils/geometry.js';
import { wrapAngle } from '../utils/math.js';

/**
 * 感知层：距离、视野角、视线遮挡。
 * 视野/反应参数由兵种数据乘难度修正后写入 AI 组件，这里只读运行时字段。
 */
export function updatePerception(
  ai,
  transform,
  turret,
  playerTransform,
  playerAlive,
  thinkDt,
  obstacles = CONFIG.arena.obstacles,
) {
  if (!playerAlive || !playerTransform) {
    ai.hasLOS = false;
    ai.lostTimer += thinkDt;
    return;
  }

  const dx = playerTransform.x - transform.x;
  const dz = playerTransform.z - transform.z;
  const distance = Math.hypot(dx, dz);
  const direction = Math.atan2(dx, dz);
  // 用炮塔朝向做视野角：车体可以侧移，炮塔仍然盯着目标
  const viewYaw = turret?.yaw ?? transform.yaw;
  const angleDelta = Math.abs(wrapAngle(direction - viewYaw));

  const inSightRange = distance <= ai.sight;
  const inFov = angleDelta <= ai.fov / 2;
  const clear = !segmentBlocked(
    transform.x,
    transform.z,
    playerTransform.x,
    playerTransform.z,
    obstacles,
    0.1,
  );

  const wasVisible = ai.hasLOS;
  const hasLOS = inSightRange && inFov && clear;

  ai.distance = distance;
  ai.hasLOS = hasLOS;

  if (hasLOS) {
    ai.lastSeenX = playerTransform.x;
    ai.lastSeenZ = playerTransform.z;
    ai.lostTimer = 0;
    if (!wasVisible) {
      ai.reactionTimer = ai.reaction;
    }
  } else {
    ai.lostTimer += thinkDt;
  }
}
