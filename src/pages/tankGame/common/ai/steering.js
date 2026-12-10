import { CONFIG } from '../config.js';
import { Collider, Input, Tank, Transform } from '../components/index.js';
import { clamp } from '../utils/math.js';
import { aabbBounds, circleIntersectsAabb } from '../utils/geometry.js';

/**
 * 移动执行层：根据当前状态计算期望移动方向，写回 Input。
 * 它不直接改 Transform，最终仍由 tankControl + movement 处理。
 */
export function updateSteering(
  world,
  entity,
  ai,
  profile,
  transform,
  playerTransform,
  playerAlive,
) {
  const input = world.get(entity, Input);
  let targetX = ai.lastSeenX;
  let targetZ = ai.lastSeenZ;
  let useArrive = false;

  if (ai.state === 'patrol') {
    const distanceToPatrol = Math.hypot(
      ai.patrolX - transform.x,
      ai.patrolZ - transform.z,
    );
    if (distanceToPatrol < 1.6 || ai.patrolTimer <= 0) {
      choosePatrolPoint(world, ai, profile);
    }

    const waypoint = nextWaypoint(ai, transform);
    if (waypoint) {
      targetX = waypoint.x;
      targetZ = waypoint.z;
    } else {
      targetX = ai.patrolX;
      targetZ = ai.patrolZ;
      useArrive = true;
    }
  } else if (ai.state === 'chase') {
    const waypoint = nextWaypoint(ai, transform);
    if (waypoint) {
      targetX = waypoint.x;
      targetZ = waypoint.z;
    } else if (playerAlive) {
      targetX = playerTransform.x;
      targetZ = playerTransform.z;
    }
  } else if (ai.state === 'search') {
    const waypoint = nextWaypoint(ai, transform);
    if (waypoint) {
      targetX = waypoint.x;
      targetZ = waypoint.z;
    } else {
      targetX = ai.lastSeenX;
      targetZ = ai.lastSeenZ;
      useArrive = true;
    }
  } else if (ai.state === 'attack' && playerAlive) {
    const dx = playerTransform.x - transform.x;
    const dz = playerTransform.z - transform.z;
    const distance = Math.hypot(dx, dz) || 1;
    const dirX = dx / distance;
    const dirZ = dz / distance;

    let radial = 0;
    if (distance > profile.preferredRange + 2) radial = 1;
    else if (distance < profile.preferredRange - 2) radial = -1;

    const strafe = profile.strafeBias * ai.strafeDir;
    targetX = transform.x + dirX * radial * 4 - dirZ * strafe * 4;
    targetZ = transform.z + dirZ * radial * 4 + dirX * strafe * 4;
    useArrive = true;
  } else if (ai.state === 'retreat' && playerAlive) {
    const dx = transform.x - playerTransform.x;
    const dz = transform.z - playerTransform.z;
    const distance = Math.hypot(dx, dz) || 1;
    targetX = transform.x + (dx / distance) * 8;
    targetZ = transform.z + (dz / distance) * 8;
    useArrive = true;
  }

  let directionX = 0;
  let directionZ = 0;
  const dx = targetX - transform.x;
  const dz = targetZ - transform.z;
  const distance = Math.hypot(dx, dz);

  if (distance > 0.001) {
    const speedScale = useArrive ? clamp(distance / 4, 0, 1) : 1;
    directionX = (dx / distance) * speedScale;
    directionZ = (dz / distance) * speedScale;
  }

  const collider = world.get(entity, Collider);
  const separation = computeSeparation(world, entity, transform, collider);
  const avoidance = computeObstacleAvoidance(
    transform,
    CONFIG.arena.obstacles,
    collider.radius,
  );

  const weights = profile.weights;
  let moveX = directionX * weights.seek
    + separation.x * weights.separation
    + avoidance.x * weights.avoid;
  let moveZ = directionZ * weights.seek
    + separation.z * weights.separation
    + avoidance.z * weights.avoid;

  const length = Math.hypot(moveX, moveZ);
  if (length > 1) {
    moveX /= length;
    moveZ /= length;
  } else if (length < 0.01) {
    moveX = 0;
    moveZ = 0;
  }

  input.moveX = moveX;
  input.moveZ = moveZ;
}

function choosePatrolPoint(world, ai, profile) {
  const limit = CONFIG.arena.halfSize - CONFIG.arena.wallThickness - CONFIG.tank.radius;

  for (let attempt = 0; attempt < 6; attempt++) {
    const angle = world.random() * Math.PI * 2;
    const radius = 3 + world.random() * profile.patrolRadius;
    const x = clamp(ai.spawnX + Math.sin(angle) * radius, -limit, limit);
    const z = clamp(ai.spawnZ + Math.cos(angle) * radius, -limit, limit);

    const blocked = CONFIG.arena.obstacles.some((obstacle) =>
      circleIntersectsAabb(x, z, CONFIG.tank.radius + 0.5, obstacle),
    );
    if (blocked) continue;

    ai.patrolX = x;
    ai.patrolZ = z;
    ai.patrolTimer = 4 + world.random() * 3;
    ai.path = [];
    ai.pathIndex = 0;
    ai.repathTimer = 0;
    return;
  }

  ai.patrolX = ai.spawnX;
  ai.patrolZ = ai.spawnZ;
  ai.patrolTimer = 3;
  ai.path = [];
  ai.pathIndex = 0;
  ai.repathTimer = 0;
}

function nextWaypoint(ai, transform) {
  while (ai.pathIndex < ai.path.length) {
    const waypoint = ai.path[ai.pathIndex];
    const distance = Math.hypot(
      waypoint.x - transform.x,
      waypoint.z - transform.z,
    );
    if (distance < 1.5) {
      ai.pathIndex++;
      continue;
    }
    return waypoint;
  }

  ai.path.length = 0;
  ai.pathIndex = 0;
  return null;
}

function computeSeparation(world, entity, transform, collider) {
  const tanks = world.query(Tank, Transform, Collider);
  let x = 0;
  let z = 0;

  for (const other of tanks) {
    if (other === entity) continue;

    const otherTransform = world.get(other, Transform);
    const otherCollider = world.get(other, Collider);
    const dx = transform.x - otherTransform.x;
    const dz = transform.z - otherTransform.z;
    const distance = Math.hypot(dx, dz);
    const range = collider.radius + otherCollider.radius + 2.5;

    if (distance > 1e-4 && distance < range) {
      const strength = 1 - distance / range;
      x += (dx / distance) * strength;
      z += (dz / distance) * strength;
    }
  }

  return normalize(x, z);
}

function computeObstacleAvoidance(transform, obstacles, radius) {
  let x = 0;
  let z = 0;
  const range = radius + 2.8;

  for (const obstacle of obstacles) {
    const { minX, maxX, minZ, maxZ } = aabbBounds(obstacle);
    const closestX = clamp(transform.x, minX, maxX);
    const closestZ = clamp(transform.z, minZ, maxZ);
    const dx = transform.x - closestX;
    const dz = transform.z - closestZ;
    const distance = Math.hypot(dx, dz);

    if (distance > 1e-4 && distance < range) {
      const strength = 1 - distance / range;
      x += (dx / distance) * strength;
      z += (dz / distance) * strength;
      continue;
    }

    if (distance <= 1e-4) {
      // 圆心在障碍内：沿最近边推出去
      const left = transform.x - minX;
      const right = maxX - transform.x;
      const top = transform.z - minZ;
      const bottom = maxZ - transform.z;
      const nearest = Math.min(left, right, top, bottom);

      if (nearest === left) x -= 1;
      else if (nearest === right) x += 1;
      else if (nearest === top) z -= 1;
      else z += 1;
    }
  }

  return normalize(x, z);
}

function normalize(x, z) {
  const length = Math.hypot(x, z);
  if (length < 1e-4) return { x: 0, z: 0 };
  return { x: x / length, z: z / length };
}
