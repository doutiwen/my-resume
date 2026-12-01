import { describe, it, expect } from 'vitest';
import {
  MARKER_COLORS,
  MARKER_LAYER_ID,
  createMarkerId,
  createMarkerLayerSpec,
  formatLonLat,
  loadMarkers,
  markersToFeatures,
  pickMarkerColor,
  saveMarkers,
} from '../markers.js';

const MARKERS = [
  { id: 'a', name: '一号点', lonLat: [102.71, 25.05], color: '#ef4444' },
  { id: 'b', name: '二号点', lonLat: [100.23, 26.87], color: '#10b981' },
];

describe('V 组：标注数据模型', () => {
  it('V1 标记 id 不重复', () => {
    const ids = new Set(Array.from({ length: 50 }, () => createMarkerId()));
    expect(ids.size).toBe(50);
  });

  it('V2 配色按序号循环', () => {
    expect(pickMarkerColor(0)).toBe(MARKER_COLORS[0]);
    expect(pickMarkerColor(MARKER_COLORS.length)).toBe(MARKER_COLORS[0]);
    expect(pickMarkerColor(MARKER_COLORS.length + 1)).toBe(MARKER_COLORS[1]);
    // 非法序号退化为第一个颜色
    expect(pickMarkerColor(undefined)).toBe(MARKER_COLORS[0]);
  });

  it('V3 标记转要素：几何为经纬度 Point，属性带名称与颜色', () => {
    const features = markersToFeatures(MARKERS);
    expect(features).toHaveLength(2);
    expect(features[0].id).toBe('a');
    expect(features[0].geometry).toEqual({ type: 'Point', coordinates: [102.71, 25.05] });
    expect(features[1].properties).toMatchObject({ name: '二号点', color: '#10b981', lon: 100.23 });
  });

  it('V4 空数据转出空要素列表', () => {
    expect(markersToFeatures()).toEqual([]);
  });

  it('V5 图层描述：颜色走属性字段，位置在顶层分组', () => {
    const spec = createMarkerLayerSpec(MARKERS);
    expect(spec.id).toBe(MARKER_LAYER_ID);
    expect(spec.kind).toBe('vector');
    expect(spec.groupType).toBe('TopLayer');
    expect(spec.style.pointColorField).toBe('color');
    expect(spec.features).toHaveLength(2);
  });

  it('V6 经纬度格式化保留四位小数', () => {
    expect(formatLonLat([102.71234, 25.05678])).toBe('102.7123°E, 25.0568°N');
    expect(formatLonLat(null)).toBe('—');
    expect(formatLonLat([])).toBe('—');
  });

  it('V7 无 window 环境读写安全降级', () => {
    expect(loadMarkers('gisMap:markers')).toEqual([]);
    expect(saveMarkers('gisMap:markers', MARKERS)).toBe(false);
  });
});
