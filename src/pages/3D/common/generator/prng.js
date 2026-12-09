/**
 * 可复现伪随机数生成器
 *
 * 双轨说明：本文件是通用工具，程序化方案与真实数据方案共用。
 * 生成层所有随机必须从 PRNG 取，禁止使用 Math.random()，
 * 否则同一个 seed 两次生成的结果无法保持一致。
 */

/**
 * 创建一个 mulberry32 伪随机生成器
 * @param {number} seed 种子，相同种子产出相同序列
 */
export function createPrng(seed = 1) {
  // 转成 32 位无符号，0 会退化成固定序列，这里兜底成 1
  let state = (seed >>> 0) || 1;

  /** 返回 [0, 1) 的浮点数 */
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  return {
    next,
    /** [min, max) 区间浮点数 */
    range: (min, max) => min + next() * (max - min),
    /** [min, max] 区间整数 */
    int: (min, max) => Math.floor(min + next() * (max - min + 1)),
    /** 以 p 的概率返回 true */
    chance: (p) => next() < p,
    /** 从数组中随机取一个元素 */
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    /** 读取当前状态，便于调试与分支派生 */
    getState: () => state,
  };
}

/**
 * 由主种子与字符串键派生一个稳定的子种子
 * 分块生成时用 (seed, tileId) 派生，可保证每个分块结果互不影响且可复现
 * @param {number} seed 主种子
 * @param {string} key 分块标识等
 */
export function deriveSeed(seed, key) {
  let h = Math.imul((seed >>> 0) || 1, 0x9e3779b1) >>> 0;
  for (let i = 0; i < key.length; i++) {
    h = Math.imul(h ^ key.charCodeAt(i), 0x85ebca6b) >>> 0;
    h ^= h >>> 13;
  }
  return h >>> 0;
}
