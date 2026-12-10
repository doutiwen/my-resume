// 纯数学工具：核心与系统共用，不依赖 three
export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function lerp(from, to, t) {
  return from + (to - from) * t;
}

/** 把角度收敛到 [-PI, PI]，避免转向时绕远路 */
export function wrapAngle(angle) {
  let result = angle;
  while (result > Math.PI) result -= Math.PI * 2;
  while (result < -Math.PI) result += Math.PI * 2;
  return result;
}

/** 朝目标角度转，单帧最多转 maxDelta */
export function approachAngle(current, target, maxDelta) {
  const delta = wrapAngle(target - current);
  if (Math.abs(delta) <= maxDelta) return target;
  return wrapAngle(current + Math.sign(delta) * maxDelta);
}

/** 插值角度时走最短弧，避免 -179° 到 179° 时转一整圈 */
export function angleLerp(from, to, t) {
  return wrapAngle(from + wrapAngle(to - from) * t);
}

/**
 * 线段与圆的相交检测。
 * 子弹每 tick 会移动一段距离，只测当前点会在高速时穿透，所以用上一帧到当前帧的线段。
 */
export function segmentCircleHit(x1, z1, x2, z2, cx, cz, radius) {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const lengthSq = dx * dx + dz * dz;

  let t = 0;
  if (lengthSq > 1e-8) {
    t = ((cx - x1) * dx + (cz - z1) * dz) / lengthSq;
    t = clamp(t, 0, 1);
  }

  const px = x1 + dx * t;
  const pz = z1 + dz * t;
  const ox = cx - px;
  const oz = cz - pz;
  return ox * ox + oz * oz <= radius * radius;
}
