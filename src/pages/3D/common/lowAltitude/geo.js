/**
 * 低空域几何工具
 *
 * 全部是二维平面（XZ）上的判定，零 three.js 依赖。
 * 低空航路的所有约束都发生在水平面上（高度由高度层给定），
 * 因此这里不引入三维向量库。
 */

/** 点是否落在建筑的定向包围盒内（可外扩 padding） */
export function pointInOBB(building, x, z, padding = 0) {
  const dx = x - building.center[0];
  const dz = z - building.center[1];
  const cos = Math.cos(building.rotation);
  const sin = Math.sin(building.rotation);
  // 世界偏移转回建筑局部坐标（绕 Y 轴旋转的逆变换）
  const localX = dx * cos - dz * sin;
  const localZ = dx * sin + dz * cos;
  return (
    Math.abs(localX) <= building.width / 2 + padding &&
    Math.abs(localZ) <= building.depth / 2 + padding
  );
}

/** 点到线段的距离（二维） */
export function distancePointToSegment2D(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const lengthSq = dx * dx + dz * dz;
  if (lengthSq < 1e-9) return Math.hypot(px - ax, pz - az);

  let t = ((px - ax) * dx + (pz - az) * dz) / lengthSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

/** 两条线段是否相交（用于快速判定最近距离为 0） */
function segmentsIntersect(ax, az, bx, bz, cx, cz, dx, dz) {
  const cross = (ox, oz, px, pz, qx, qz) =>
    (px - ox) * (qz - oz) - (pz - oz) * (qx - ox);

  const d1 = cross(cx, cz, dx, dz, ax, az);
  const d2 = cross(cx, cz, dx, dz, bx, bz);
  const d3 = cross(ax, az, bx, bz, cx, cz);
  const d4 = cross(ax, az, bx, bz, dx, dz);

  return (
    ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) &&
    ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))
  );
}

/** 两条线段的最短距离（二维） */
export function segmentDistance2D(a, b, c, d) {
  if (segmentsIntersect(a.x, a.z, b.x, b.z, c.x, c.z, d.x, d.z)) return 0;

  return Math.min(
    distancePointToSegment2D(a.x, a.z, c.x, c.z, d.x, d.z),
    distancePointToSegment2D(b.x, b.z, c.x, c.z, d.x, d.z),
    distancePointToSegment2D(c.x, c.z, a.x, a.z, b.x, b.z),
    distancePointToSegment2D(d.x, d.z, a.x, a.z, b.x, b.z)
  );
}

/** 点到圆心的平面距离是否小于半径 */
export function insideCircle(x, z, circle, padding = 0) {
  return Math.hypot(x - circle.x, z - circle.z) < circle.radius + padding;
}
