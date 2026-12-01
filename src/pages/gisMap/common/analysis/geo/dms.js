/**
 * 角度解析与格式化
 * 支持三种写法：十进制度 "100.26648"、度分秒 "100°15'59.33""
 * 以及空格分隔的 "100 15 59.33"
 */

/** 十进制度是否有限 */
function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

/**
 * 解析为十进制度
 * @param {string|number} input
 * @returns {number} 无法解析时返回 NaN
 */
export function parseDms(input) {
  if (input === null || input === undefined) return NaN;

  const text = String(input).trim();
  if (!text) return NaN;

  // 纯数字直接返回，覆盖十进制度的常见输入
  const direct = Number(text);
  if (Number.isFinite(direct)) return direct;

  // 按非数字字符切分，兼容 ° ' " 以及空格分隔
  const parts = text.split(/[^\d.\-+]+/).filter((part) => part !== '');
  if (!parts.length) return NaN;

  if (parts.length === 1) {
    const single = Number(parts[0]);
    return Number.isFinite(single) ? single : NaN;
  }

  const degrees = Number(parts[0]);
  const minutes = Number(parts[1] ?? 0);
  const seconds = Number(parts[2] ?? 0);
  if (![degrees, minutes, seconds].every(Number.isFinite)) return NaN;

  // 符号由度分秒整体决定，避免负号只作用在度数上
  const negative = degrees < 0 || text.startsWith('-');
  const magnitude = Math.abs(degrees) + minutes / 60 + seconds / 3600;
  return negative ? -magnitude : magnitude;
}

/**
 * 十进制度 → 度分秒
 * @returns {{ degree: number, minute: number, second: number }}
 */
export function toDms(value) {
  const decimal = Number(value);
  if (!isFiniteNumber(decimal)) return { degree: 0, minute: 0, second: 0 };

  const negative = decimal < 0;
  const abs = Math.abs(decimal);

  const degree = Math.floor(abs);
  const minuteFloat = (abs - degree) * 60;
  const minute = Math.floor(minuteFloat);
  // 保留两位小数，避免 59.9999 这类浮点尾巴
  const second = Number(((minuteFloat - minute) * 60).toFixed(2));

  return { degree: negative ? -degree : degree, minute, second };
}

/** 度分秒对象 → 十进制度 */
export function dmsToDecimal({ degree = 0, minute = 0, second = 0 } = {}) {
  const degrees = Number(degree) || 0;
  const minutes = Number(minute) || 0;
  const seconds = Number(second) || 0;

  const negative = degrees < 0 || Object.is(degrees, -0);
  const magnitude = Math.abs(degrees) + minutes / 60 + seconds / 3600;
  return negative ? -magnitude : magnitude;
}

/** 格式化为 "100°15'59.33"" */
export function formatDms(value) {
  const { degree, minute, second } = toDms(value);
  return `${degree}°${minute}'${second}"`;
}
