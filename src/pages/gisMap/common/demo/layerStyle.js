/**
 * 数据驱动样式（分级设色）
 * 除了产出样式函数，还输出分档信息，让图例能复用同一套色带，
 * 避免「地图配色」和「图例配色」各算一遍导致对不上
 */
import Style from 'ol/style/Style.js';
import Fill from 'ol/style/Fill.js';
import Stroke from 'ol/style/Stroke.js';

/** 五级顺序色带 */
export const DEFAULT_COLORS = ['#E5FFF2', '#B4FDD9', '#85FABF', '#32F08C', '#0FDC78'];

/** 用分位数切分档位，避免长尾把颜色压到一档 */
function createBreaks(values, steps) {
  const sorted = values.slice().sort((a, b) => a - b);
  const breaks = [];
  for (let i = 1; i < steps; i += 1) {
    const index = Math.min(sorted.length - 1, Math.floor((i / steps) * sorted.length));
    breaks.push(sorted[index]);
  }
  return breaks;
}

/**
 * 创建分级设色
 * @param {{ values: number[], steps?: number, colors?: string[], field?: string }} options
 * @returns {{ style: Function, buckets: Array<{index:number,color:string,min:number|null,max:number|null}>, breaks: number[] }}
 */
export function createChoropleth(options = {}) {
  const values = options.values ?? [];
  const colors = options.colors ?? DEFAULT_COLORS;
  const steps = options.steps ?? colors.length;
  const field = options.field ?? 'area';
  const breaks = createBreaks(values, steps);

  // 分档区间：(-∞, b1]、(b1, b2]、...、(bn, +∞)
  const buckets = [];
  let lower = null;
  for (let i = 0; i <= breaks.length; i += 1) {
    const upper = i < breaks.length ? breaks[i] : null;
    buckets.push({ index: i, color: colors[Math.min(i, colors.length - 1)], min: lower, max: upper });
    lower = upper;
  }

  // 样式对象按「档位 + 是否选中」缓存，避免每帧重建
  const cache = new Map();

  function buildStyle(index, selected) {
    const key = `${index}-${selected ? 1 : 0}`;
    let style = cache.get(key);
    if (!style) {
      style = new Style({
        fill: new Fill({ color: colors[Math.min(index, colors.length - 1)] }),
        stroke: new Stroke({
          color: selected ? '#0B3D24' : 'rgba(23, 23, 23, 0.35)',
          width: selected ? 2.5 : 1,
        }),
      });
      cache.set(key, style);
    }
    return style;
  }

  function style(feature) {
    const value = feature.get(field) ?? 0;
    let index = breaks.findIndex((breakValue) => value <= breakValue);
    if (index === -1) index = breaks.length;
    return buildStyle(index, feature.get('selected') === true);
  }

  return { style, buckets, breaks };
}

/** 只要样式函数时的快捷方式 */
export function createChoroplethStyle(options = {}) {
  return createChoropleth(options).style;
}

/** 区域分隔线样式：不参与分级着色时使用；仍保留选中高亮 */
export function createOutlineStyle() {
  const normal = new Style({
    fill: new Fill({ color: 'rgba(15, 220, 120, 0.10)' }),
    stroke: new Stroke({ color: 'rgba(23, 23, 23, 0.45)', width: 1 }),
  });
  const highlight = new Style({
    fill: new Fill({ color: 'rgba(15, 220, 120, 0.30)' }),
    stroke: new Stroke({ color: '#0B3D24', width: 2.5 }),
  });

  return (feature) => (feature.get('selected') === true ? highlight : normal);
}
