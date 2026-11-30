// 真实天文参数 → 画面可视参数的压缩映射
// 原则：不追求真实比例，但保留“谁快谁慢”的天文顺序
//
// 为什么需要压缩？
// 真实周期跨度接近 700 倍（水星 88 天 vs 海王星 60182 天）。
// 直接按比例缩放，要么内行星快成一片虚影，要么外行星一年都不动。
// 这里用「幂函数压缩 + 归一化 + 线性映射」，把跨度压到 8~90 秒，顺序不变、节奏可看。

import { clamp } from './math.js';

// 参考区间：水星 87.97 天 <-> 海王星 60182 天
const MIN_PERIOD = 87.97;
const MAX_PERIOD = 60182;
const MIN_PERIOD_SECONDS = 8;
const MAX_PERIOD_SECONDS = 90;

/**
 * 真实公转周期（天）→ 可视公转周期（秒）
 * 用 0.45 次幂压缩，水星最快约 8 秒，海王星最慢约 90 秒
 *
 * 计算步骤：
 * 1. 对周期取 0.45 次幂：大周期被压得更狠，小周期保留差异
 * 2. 归一化到 [0,1]：以水星、海王星为两端
 * 3. 映射到 [8, 90] 秒；clamp 防止越界数据把天体甩出观察范围
 */
export function orbitalPeriodSeconds(days) {
  const t =
    (Math.pow(days, 0.45) - Math.pow(MIN_PERIOD, 0.45)) /
    (Math.pow(MAX_PERIOD, 0.45) - Math.pow(MIN_PERIOD, 0.45));
  return MIN_PERIOD_SECONDS + clamp(t, 0, 1) * (MAX_PERIOD_SECONDS - MIN_PERIOD_SECONDS);
}

/**
 * 真实自转周期（天，负值表示逆行）→ 自转角速度（rad/s）
 * 巨行星自转快、金星极慢，负值保留转向
 *
 * 计算步骤：
 * 1. 以 0.38 为基准、对自转周期开平方，得到「周期越短转得越快」的角速度
 * 2. 下限 0.02 / 上限 0.9：避免金星(243 天)几乎不转、木星(0.41 天)转出残影
 * 3. 用 Math.sign 把金星、天王星的逆行方向保留下来
 */
export function spinAngularSpeed(days) {
  const magnitude = 0.38 / Math.sqrt(Math.max(Math.abs(days), 0.2));
  return Math.sign(days) * clamp(magnitude, 0.02, 0.9);
}
