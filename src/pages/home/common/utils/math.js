// 通用数学工具：缓动、阻尼插值、角度换算

export const DEG2RAD = Math.PI / 180;

/** 角度转弧度 */
export const degToRad = (deg) => deg * DEG2RAD;

/** 数值夹取 */
export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/** 线性插值 */
export const lerp = (a, b, t) => a + (b - a) * t;

/**
 * 帧率无关的指数阻尼插值
 * @param {number} current 当前值
 * @param {number} target 目标值
 * @param {number} lambda 收敛速度，越大越快
 * @param {number} dt 帧间隔（秒）
 *
 * 公式：current + (target - current) * (1 - e^(-lambda * dt))
 * 相比 current += (target - current) * 0.1：
 * - 每帧的追赶比例随 dt 变化，60fps 与 120fps 下手感一致
 * - 目标值越近步长越小，天然带缓出，不会过冲
 * 本项目的 hover 缩放、公转降速、轨道线提亮都用它做过渡。
 */
export const damp = (current, target, lambda, dt) => current + (target - current) * (1 - Math.exp(-lambda * dt));

/** 二次缓入，用于点击行星时的放大动画 */
export const easeInQuad = (t) => t * t;

/** 三次缓出，用于界面元素入场 */
export const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
