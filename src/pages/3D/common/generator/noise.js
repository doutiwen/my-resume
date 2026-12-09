/**
 * 值噪声与 FBM（分形布朗运动）
 *
 * 生成层工具，零 three.js 依赖，可整体搬进 Worker。
 * 地形起伏、山脊轮廓、路网扰动都基于这里的噪声。
 */

/**
 * 32 位整数哈希，返回 [0, 1)
 * 用 Math.imul 保证乘法是 32 位整数语义，避免 JS 双精度导致溢出丢精度
 */
function hash2(x, y, seed) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

// 平滑插值，避免网格状的棱线
const smooth = (t) => t * t * (3 - 2 * t);

/**
 * 二维值噪声
 * @returns {number} [0, 1)
 */
export function valueNoise2D(x, y, seed) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = smooth(x - x0);
  const fy = smooth(y - y0);

  const a = hash2(x0, y0, seed);
  const b = hash2(x0 + 1, y0, seed);
  const c = hash2(x0, y0 + 1, seed);
  const d = hash2(x0 + 1, y0 + 1, seed);

  const top = a + (b - a) * fx;
  const bottom = c + (d - c) * fx;
  return top + (bottom - top) * fy;
}

/**
 * 二维 FBM，多倍频叠加，产生自然的起伏感
 * @returns {number} [0, 1)
 */
export function fbm2D(x, y, seed, { octaves = 5, lacunarity = 2, gain = 0.5 } = {}) {
  let amplitude = 1;
  let frequency = 1;
  let sum = 0;
  let norm = 0;

  for (let i = 0; i < octaves; i++) {
    // 每层换一个种子，避免各层完全相关导致形态呆板
    sum += valueNoise2D(x * frequency, y * frequency, seed + i * 7919) * amplitude;
    norm += amplitude;
    amplitude *= gain;
    frequency *= lacunarity;
  }

  return norm > 0 ? sum / norm : 0;
}

/**
 * 山脊型噪声：把 FBM 折一下，形成连续的山脊线
 * 用来给山体加层次，比纯 FBM 更像真实山形
 */
export function ridged2D(x, y, seed, opts) {
  const n = fbm2D(x, y, seed, opts);
  return 1 - Math.abs(n * 2 - 1);
}

/** 平滑阶跃，edge0 到 edge1 之间做 S 形过渡 */
export const smoothstep = (edge0, edge1, x) => {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
};

/** 数值夹紧 */
export const clamp = (v, min, max) => (v < min ? min : v > max ? max : v);
