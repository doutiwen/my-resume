/**
 * 标注数据模型
 * 标注只保存「经纬度 + 名称 + 颜色」，与渲染引擎无关，可整体序列化
 */
import { LayerGroupType, LayerKind } from '../../kernel/index.js';

/** 标记配色，对应原模块的「标记图标」，改为纯色圆点以摆脱引擎图标依赖 */
export const MARKER_COLORS = ['#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6'];

export const MARKER_LAYER_ID = 'sign:markers';
export const MARKER_DRAFT_LAYER_ID = 'sign:draft';

let markerSeed = 0;

/** 生成标记 id：时间戳 + 自增序号，同一毫秒内连续添加也不冲突 */
export function createMarkerId() {
  markerSeed += 1;
  return `marker-${Date.now().toString(36)}-${markerSeed}`;
}

/** 按序号取色，保证相邻标记颜色不同 */
export function pickMarkerColor(index) {
  const position = Number.isFinite(index) ? Math.abs(Math.trunc(index)) : 0;
  return MARKER_COLORS[position % MARKER_COLORS.length];
}

/** 经纬度可读格式 */
export function formatLonLat(lonLat) {
  if (!Array.isArray(lonLat) || lonLat.length !== 2) return '—';
  return `${lonLat[0].toFixed(4)}°E, ${lonLat[1].toFixed(4)}°N`;
}

/** 标记 → 内核要素；geometry 为 GeoJSON Point，坐标 [经度, 纬度] */
export function markersToFeatures(markers = []) {
  return markers.map((marker) => ({
    id: marker.id,
    properties: {
      name: marker.name,
      color: marker.color,
      lon: marker.lonLat[0],
      lat: marker.lonLat[1],
    },
    geometry: { type: 'Point', coordinates: [marker.lonLat[0], marker.lonLat[1]] },
  }));
}

/** 标记图层描述：颜色按要素属性取，由内核翻译成样式函数 */
export function createMarkerLayerSpec(markers = []) {
  return {
    id: MARKER_LAYER_ID,
    kind: LayerKind.VECTOR,
    groupType: LayerGroupType.TOP,
    features: markersToFeatures(markers),
    style: {
      pointColorField: 'color',
      pointColor: MARKER_COLORS[0],
      pointRadius: 7,
      pointStrokeColor: '#ffffff',
      pointStrokeWidth: 2,
    },
  };
}

/** 从 localStorage 读取标记；结构不完整或解析失败都按「没有标记」处理 */
export function loadMarkers(storageKey) {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item) => item?.id && Array.isArray(item.lonLat) && item.lonLat.length === 2
    );
  } catch {
    return [];
  }
}

/** 写入 localStorage；返回是否写入成功（隐私模式等场景会失败） */
export function saveMarkers(storageKey, markers = []) {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(markers));
    return true;
  } catch {
    return false;
  }
}
