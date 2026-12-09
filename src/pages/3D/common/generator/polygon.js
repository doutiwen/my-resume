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

/**
 * 按「每条边各自的退让距离」向内收多边形
 *
 * 与 insetPolygon 的区别：后者按顶点朝质心收缩，只适合等距退线；
 * 街区四条边往往挨着不同等级的道路（主干路 42m、支路 12m），
 * 每条边要退的距离并不相同，必须做真正的"偏置直线求交"：
 *   · 每条边沿内法线平移各自的距离
 *   · 相邻两条偏置线求交点，得到新顶点
 *
 * 多边形必须是逆时针（内部在每条有向边的左侧）。
 *
 * @param {Array<[number,number]>} polygon 逆时针多边形
 * @param {number[]} distances 与边一一对应的退让距离（米）
 * @returns {Array<[number,number]>} 收进后的多边形；退化时回退到等距收缩
 */
export function insetPolygonPerEdge(polygon, distances) {
  const n = polygon.length;
  if (!n || distances.length !== n) return polygon.map((p) => [p[0], p[1]]);

  const lines = [];
  for (let i = 0; i < n; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % n];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const len = Math.hypot(dx, dz) || 1;
    const tx = dx / len;
    const tz = dz / len;
    // 逆时针多边形的内法线 = 方向向量左转 90°
    const nx = -tz;
    const nz = tx;
    const inset = distances[i] ?? 0;

    lines.push({
      px: a[0] + nx * inset,
      pz: a[1] + nz * inset,
      tx,
      tz,
    });
  }

  const result = [];
  for (let i = 0; i < n; i++) {
    const prev = lines[(i - 1 + n) % n];
    const cur = lines[i];
    // 二维直线求交：prev.p + t·prev.t = cur.p + s·cur.t
    const denom = prev.tx * cur.tz - prev.tz * cur.tx;
    if (Math.abs(denom) < 1e-6) {
      // 相邻边平行（退化），取当前边偏移后的起点兜底
      result.push([cur.px, cur.pz]);
      continue;
    }

    const ox = cur.px - prev.px;
    const oz = cur.pz - prev.pz;
    const t = (ox * cur.tz - oz * cur.tx) / denom;
    result.push([prev.px + prev.tx * t, prev.pz + prev.tz * t]);
  }

  // 退让距离过大时相邻边会交叉成自交多边形，面积会掉到 0 以下。
  // 这种情况回退到最小距离的等距收缩，宁可多留一点地也不能产出坏几何
  const resultArea = signedArea(result);
  if (!Number.isFinite(resultArea) || resultArea <= 0) {
    return insetPolygon(polygon, Math.min(...distances));
  }

  return result;
}

