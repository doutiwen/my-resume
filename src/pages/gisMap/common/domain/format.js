/**
 * 自然资源业务格式化
 * 用地面积统一用公顷展示，超过 1 万公顷时换算为万公顷，避免大数难读。
 */

/** 千分位分组；不依赖 toLocaleString，避免不同运行时输出不一致 */
function groupThousands(value) {
  return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

/** 平方米 → 公顷 */
export function squareMetersToHectares(squareMeters) {
  return Number.isFinite(squareMeters) ? squareMeters / 10000 : 0;
}

/** 面积可读化：平方米入参，输出公顷 / 万公顷 */
export function formatAreaHa(squareMeters) {
  if (!Number.isFinite(squareMeters) || squareMeters < 0) return '—';
  const hectares = squareMeters / 10000;
  if (hectares >= 10000) return `${(hectares / 10000).toFixed(2)} 万公顷`;
  if (hectares >= 100) return `${groupThousands(Math.round(hectares))} 公顷`;
  return `${hectares.toFixed(2)} 公顷`;
}

/** 占比可读化：0~1 的比值 → 百分比 */
export function formatPercent(ratio) {
  if (!Number.isFinite(ratio)) return '—';
  return `${(ratio * 100).toFixed(1)}%`;
}
