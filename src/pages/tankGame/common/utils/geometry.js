import { clamp } from './math.js';

/** 取出 AABB 的四个边界 */
export function aabbBounds(box) {
  return {
    minX: box.x - box.width / 2,
    maxX: box.x + box.width / 2,
    minZ: box.z - box.depth / 2,
    maxZ: box.z + box.depth / 2,
  };
}

/**
 * 线段与 AABB 相交检测（Liang-Barsky）。
 * padding 用于把障碍向外扩一点，避免子弹/坦克贴边穿透。
 */
export function segmentIntersectsAabb(x1, z1, x2, z2, box, padding = 0) {
  const { minX, maxX, minZ, maxZ } = aabbBounds(box);
  const left = minX - padding;
  const right = maxX + padding;
  const top = minZ - padding;
  const bottom = maxZ + padding;

  const dx = x2 - x1;
  const dz = z2 - z1;
  const p = [-dx, dx, -dz, dz];
  const q = [x1 - left, right - x1, z1 - top, bottom - z1];

  let t0 = 0;
  let t1 = 1;

  for (let i = 0; i < 4; i++) {
    if (Math.abs(p[i]) < 1e-8) {
      if (q[i] < 0) return false;
      continue;
    }

    const ratio = q[i] / p[i];
    if (p[i] < 0) {
      if (ratio > t1) return false;
      if (ratio > t0) t0 = ratio;
    } else {
      if (ratio < t0) return false;
      if (ratio < t1) t1 = ratio;
    }
  }

  return true;
}

/** 圆与 AABB 是否相交 */
export function circleIntersectsAabb(x, z, radius, box) {
  const { minX, maxX, minZ, maxZ } = aabbBounds(box);
  const closestX = clamp(x, minX, maxX);
  const closestZ = clamp(z, minZ, maxZ);
  const dx = x - closestX;
  const dz = z - closestZ;
  return dx * dx + dz * dz <= radius * radius;
}

/**
 * 把圆推出 AABB，直接修改 transform.x / transform.z。
 * 返回是否发生了推出。
 */
export function resolveCircleAabb(transform, radius, box) {
  const { minX, maxX, minZ, maxZ } = aabbBounds(box);
  const closestX = clamp(transform.x, minX, maxX);
  const closestZ = clamp(transform.z, minZ, maxZ);

  const dx = transform.x - closestX;
  const dz = transform.z - closestZ;
  const distanceSq = dx * dx + dz * dz;

  if (distanceSq > radius * radius) return false;

  if (distanceSq > 1e-8) {
    const distance = Math.sqrt(distanceSq);
    const push = radius - distance;
    transform.x += (dx / distance) * push;
    transform.z += (dz / distance) * push;
    return true;
  }

  // 圆心在盒子里：沿最近的一条边推出去
  const left = transform.x - minX;
  const right = maxX - transform.x;
  const top = transform.z - minZ;
  const bottom = maxZ - transform.z;
  const nearest = Math.min(left, right, top, bottom);

  if (nearest === left) transform.x = minX - radius;
  else if (nearest === right) transform.x = maxX + radius;
  else if (nearest === top) transform.z = minZ - radius;
  else transform.z = maxZ + radius;

  return true;
}

/** 线段是否被任意一个障碍挡住 */
export function segmentBlocked(x1, z1, x2, z2, obstacles, padding = 0) {
  for (const obstacle of obstacles) {
    if (segmentIntersectsAabb(x1, z1, x2, z2, obstacle, padding)) return true;
  }
  return false;
}
