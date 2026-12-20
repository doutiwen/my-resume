import { describe, it, expect } from 'vitest';
import {
  isGeographic,
  lonLatExtentToView,
  lonLatToView,
  viewExtentToLonLat,
  viewToLonLat,
} from '../openlayers/projection.js';

const KUNMING = [102.7, 25.04];

describe('V 组：投影适配', () => {
  it('V1 4326 视图下经纬度就是视图坐标', () => {
    expect(isGeographic('EPSG:4326')).toBe(true);
    expect(lonLatToView(KUNMING, 'EPSG:4326')).toEqual(KUNMING);
    expect(viewToLonLat(KUNMING, 'EPSG:4326')).toEqual(KUNMING);
  });

  it('V2 3857 视图下坐标被换算成米制', () => {
    expect(isGeographic('EPSG:3857')).toBe(false);
    const [x, y] = lonLatToView(KUNMING, 'EPSG:3857');
    // 昆明在 Web Mercator 下大约位于东经 1.14e7 米、北纬 2.88e6 米
    expect(x).toBeGreaterThan(1.1e7);
    expect(x).toBeLessThan(1.2e7);
    expect(y).toBeGreaterThan(2.8e6);
    expect(y).toBeLessThan(3.0e6);
  });

  it('V3 3857 投影往返可逆', () => {
    const roundTrip = viewToLonLat(lonLatToView(KUNMING, 'EPSG:3857'), 'EPSG:3857');
    expect(roundTrip[0]).toBeCloseTo(KUNMING[0], 9);
    expect(roundTrip[1]).toBeCloseTo(KUNMING[1], 9);
  });

  it('V4 范围换算往返可逆', () => {
    const extent = [100, 25, 102, 27];
    const viewExtent = lonLatExtentToView(extent, 'EPSG:3857');
    expect(viewExtent[0]).toBeGreaterThan(1e7);

    const back = viewExtentToLonLat(viewExtent, 'EPSG:3857');
    expect(back[0]).toBeCloseTo(extent[0], 9);
    expect(back[1]).toBeCloseTo(extent[1], 9);
    expect(back[2]).toBeCloseTo(extent[2], 9);
    expect(back[3]).toBeCloseTo(extent[3], 9);
  });

  it('V5 空入参返回 null', () => {
    expect(lonLatToView(null, 'EPSG:3857')).toBeNull();
    expect(viewToLonLat(null, 'EPSG:3857')).toBeNull();
    expect(lonLatExtentToView(null, 'EPSG:3857')).toBeNull();
    expect(viewExtentToLonLat(null, 'EPSG:3857')).toBeNull();
  });

  it('V6 4326 范围换算返回副本而不是原引用', () => {
    const extent = [100, 25, 102, 27];
    const result = lonLatExtentToView(extent, 'EPSG:4326');
    expect(result).toEqual(extent);
    expect(result).not.toBe(extent);
  });

  it('V7 CGCS2000（EPSG:4490）按经纬度视图处理，与 4326 数值等价', () => {
    expect(isGeographic('EPSG:4490')).toBe(true);
    expect(lonLatToView(KUNMING, 'EPSG:4490')).toEqual(KUNMING);
    expect(viewToLonLat(KUNMING, 'EPSG:4490')).toEqual(KUNMING);

    const extent = [100, 25, 102, 27];
    const viewExtent = lonLatExtentToView(extent, 'EPSG:4490');
    expect(viewExtent).toEqual(extent);
    expect(viewExtent).not.toBe(extent);
    expect(viewExtentToLonLat(viewExtent, 'EPSG:4490')).toEqual(extent);
  });
});
