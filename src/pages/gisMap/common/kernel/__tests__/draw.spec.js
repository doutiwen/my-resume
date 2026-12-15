import { describe, it, expect } from 'vitest';
import GeoJSON from 'ol/format/GeoJSON.js';
import Circle from 'ol/geom/Circle.js';
import { circleToPolygonGeometry } from '../openlayers/draw.js';

describe('Draw 组：绘制几何归一化', () => {
  it('D1 圆被采样成闭合 Polygon，顶点都在半径上', () => {
    const circle = new Circle([100, 25], 2);
    const polygon = circleToPolygonGeometry(circle, 0.01);

    expect(polygon.getType()).toBe('Polygon');
    const ring = polygon.getCoordinates()[0];
    // 首尾闭合
    expect(ring[0]).toEqual(ring[ring.length - 1]);
    // 大圆半径按分辨率自适应，分段数封顶 128
    expect(ring).toHaveLength(129);

    for (const [x, y] of ring.slice(0, -1)) {
      const distance = Math.hypot(x - 100, y - 25);
      expect(distance).toBeCloseTo(2, 10);
    }
  });

  it('D2 拿不到分辨率或圆很小时，分段数落在 32 ~ 128 之间', () => {
    expect(circleToPolygonGeometry(new Circle([0, 0], 1)).getCoordinates()[0]).toHaveLength(65);
    expect(circleToPolygonGeometry(new Circle([0, 0], 0.1), 1).getCoordinates()[0]).toHaveLength(33);
  });

  it('D3 3857 下的圆采样后能写出经纬度 Polygon，不再是空 GeometryCollection', () => {
    // 中心约 100°E, 24.5°N；半径 10 万米
    const circle = new Circle([11131949, 2800000], 100000);
    const geometry = circleToPolygonGeometry(circle, 1000);
    const geojson = new GeoJSON().writeGeometryObject(geometry, {
      dataProjection: 'EPSG:4326',
      featureProjection: 'EPSG:3857',
    });

    expect(geojson.type).toBe('Polygon');
    const ring = geojson.coordinates[0];
    expect(ring.length).toBeGreaterThan(32);
    for (const [lon, lat] of ring) {
      expect(Math.abs(lon - 100)).toBeLessThan(1.5);
      expect(Math.abs(lat - 24.4)).toBeLessThan(1.5);
    }
  });
});
