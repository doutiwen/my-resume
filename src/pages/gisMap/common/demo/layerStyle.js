/**
 * 数据驱动样式（分级设色）
 * 除了产出样式函数，还输出分档信息，让图例能复用同一套色带，
 * 避免「地图配色」和「图例配色」各算一遍导致对不上
 */
import Style from 'ol/style/Style.js';
import Fill from 'ol/style/Fill.js';
import Stroke from 'ol/style/Stroke.js';
import {
  CONTROL_LAYERS,
  DEFAULT_LAND_USE_STYLE,
  LAND_USE_CATEGORIES,
  PARCEL_STYLE,
} from '../domain/landUse.js';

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

/** 行政区参考边界：只做位置参考，不参与专题配色 */
export function createAdminBoundaryStyle() {
  return new Style({
    fill: new Fill({ color: 'rgba(148, 163, 184, 0.10)' }),
    stroke: new Stroke({ color: 'rgba(71, 85, 105, 0.55)', width: 1 }),
  });
}

/**
 * 现状地类样式：按要素 category 取一级类配色
 * 样式实例按类别缓存复用，避免每帧重复构造
 */
export function createLandUseStyle() {
  const cache = new Map();

  function styleFor(category) {
    if (!cache.has(category)) {
      const meta = LAND_USE_CATEGORIES[category] ?? DEFAULT_LAND_USE_STYLE;
      cache.set(
        category,
        new Style({
          fill: new Fill({ color: meta.color }),
          stroke: new Stroke({ color: meta.strokeColor, width: 1 }),
        })
      );
    }
    return cache.get(category);
  }

  return (feature) => styleFor(feature.get('category'));
}

/**
 * 重点管控要素样式：按 category 从 CONTROL_LAYERS 取色
 * 同时适用于单独图层（基本农田/红线/开发边界）与卷帘右侧的规划合成层
 */
export function createControlStyle() {
  const cache = new Map();

  function styleFor(category) {
    if (!cache.has(category)) {
      const meta = CONTROL_LAYERS[category];
      const style = meta
        ? new Style({
            fill: new Fill({ color: meta.fillColor }),
            stroke: new Stroke({
              color: meta.strokeColor,
              width: 1.8,
              lineDash: meta.dashed ? [6, 4] : undefined,
            }),
          })
        : new Style({
            fill: new Fill({ color: 'rgba(148, 163, 184, 0.18)' }),
            stroke: new Stroke({ color: '#64748B', width: 1.4 }),
          });
      cache.set(category, style);
    }
    return cache.get(category);
  }

  return (feature) => styleFor(feature.get('category'));
}

/** 拟用地范围：未选中为细虚线，选中后加粗加深 */
export function createParcelStyle() {
  const normal = new Style({
    fill: new Fill({ color: PARCEL_STYLE.fillColor }),
    stroke: new Stroke({
      color: PARCEL_STYLE.strokeColor,
      width: PARCEL_STYLE.strokeWidth,
      lineDash: PARCEL_STYLE.dashed ? [8, 5] : undefined,
    }),
  });
  const selected = new Style({
    fill: new Fill({ color: 'rgba(15, 23, 42, 0.16)' }),
    stroke: new Stroke({ color: PARCEL_STYLE.strokeColor, width: 3.4 }),
  });

  return (feature) => (feature.get('selected') === true ? selected : normal);
}
