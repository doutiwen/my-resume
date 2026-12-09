/**
 * 二维多边形工具
 *
 * 坐标约定：数组元素为 [x, z]，与生成层其它模块一致（俯视平面，y 轴朝上）。
 * 零 three.js 依赖，可整体搬进 Worker。
 */

/** 带符号面积：逆时针为正。叉积和的一半 */
export function signedArea(polygon) {
  let sum = 0;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    sum += a[0] * b[1] - b[0] * a[1];
  }
  return sum / 2;
}

/** 面积（恒为正） */
export function area(polygon) {
  return Math.abs(signedArea(polygon));
}

/** 质心（顶点平均，对四边形足够） */
export function centroid(polygon) {
  let cx = 0;
  let cz = 0;
  for (const p of polygon) {
    cx += p[0];
    cz += p[1];
  }
  return [cx / polygon.length, cz / polygon.length];
}

/** 两点距离 */
export function distance2d(a, b) {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

/** 两点线性插值 */
export function lerp2d(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

/** 把多边形顶点朝质心收缩，用于建筑退线 */
export function insetPolygon(polygon, inset) {
  if (inset <= 0) return polygon.map((p) => [p[0], p[1]]);

  const [cx, cz] = centroid(polygon);

  return polygon.map((p) => {
    const dx = cx - p[0];
    const dz = cz - p[1];
    const len = Math.hypot(dx, dz);
    if (len < 1e-6) return [p[0], p[1]];
    // 收缩比例封顶，避免小地块被收缩成一点
    const k = Math.min(inset / len, 0.3);
    return [p[0] + dx * k, p[1] + dz * k];
  });
}

/** 统一为逆时针方向 */
export function ensureCounterClockwise(polygon) {
  return signedArea(polygon) < 0 ? polygon.slice().reverse() : polygon;
}
