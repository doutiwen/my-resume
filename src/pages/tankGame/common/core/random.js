/**
 * 带种子的伪随机数生成器。
 * AI 巡逻点、侧移方向、开火散布都走它，方便后续做回放和确定性测试。
 */
export function mulberry32(seed) {
  let state = seed >>> 0;

  return function random() {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}
