import { describe, it, expect } from 'vitest';
import ImageLayer from 'ol/layer/Image.js';
import TileLayer from 'ol/layer/Tile.js';
import VectorLayer from 'ol/layer/Vector.js';
import {
  LEGACY_TYPE_MAP,
  createLayerFromSpec,
  resolveLegacyType,
} from '../openlayers/layers.js';
import { GROUP_Z_INDEX, LayerGroupType, LayerKind } from '../types.js';
import { MapTypeEnum } from '../../index.types.js';

const SQUARE = {
  type: 'Polygon',
  coordinates: [[[100, 25], [101, 25], [101, 26], [100, 26], [100, 25]]],
};

describe('U 组：图层契约与映射', () => {
  it('U1 旧模块 16 种图层类型全部出现在映射表里', () => {
    const legacyTypes = Object.values(MapTypeEnum);
    expect(legacyTypes).toHaveLength(16);

    for (const legacyType of legacyTypes) {
      expect(LEGACY_TYPE_MAP, `缺少映射: ${legacyType}`).toHaveProperty(legacyType);
    }
  });

  it('U2 映射结果收敛到 4 类 source', () => {
    const kinds = new Set(
      Object.values(LEGACY_TYPE_MAP)
        .map((item) => item.kind)
        .filter((kind) => kind !== 'unsupported')
    );
    expect([...kinds].sort()).toEqual(['raster', 'tile', 'vector', 'vector-tile']);
  });

  it('U3 未纳入契约的类型被明确标记', () => {
    expect(LEGACY_TYPE_MAP.SceneLayer.kind).toBe('unsupported');
    expect(LEGACY_TYPE_MAP.WMTSLayer.unsupported).toBe(true);
    expect(LEGACY_TYPE_MAP.TianDituLayer.unsupported).toBe(true);
  });

  it('U4 resolveLegacyType 能翻译旧类型', () => {
    expect(resolveLegacyType('GeoJsonLayer')).toEqual({ kind: 'vector' });
    expect(resolveLegacyType('TileLayer')).toEqual({ kind: 'tile', sourceType: 'xyz' });
    expect(resolveLegacyType('NotExists')).toBeNull();
  });

  it('U5 矢量图层：要素、属性、层级均正确', () => {
    const layer = createLayerFromSpec(
      {
        id: 'provinces',
        kind: LayerKind.VECTOR,
        groupType: LayerGroupType.ANALYSIS,
        features: [{ id: 1, geometry: SQUARE, properties: { name: 'A区' } }],
        style: { fillColor: '#0fdc78', strokeColor: '#004d26', strokeWidth: 1 },
      },
      { projection: 'EPSG:4326' }
    );

    expect(layer).toBeInstanceOf(VectorLayer);
    expect(layer.get('id')).toBe('provinces');
    expect(layer.get('groupType')).toBe(LayerGroupType.ANALYSIS);
    expect(layer.getVisible()).toBe(true);
    expect(layer.getZIndex()).toBe(GROUP_Z_INDEX[LayerGroupType.ANALYSIS]);

    const features = layer.getSource().getFeatures();
    expect(features).toHaveLength(1);
    expect(features[0].get('name')).toBe('A区');
  });

  it('U6 3857 视图下要素会被重投影成米制坐标', () => {
    const layer = createLayerFromSpec(
      {
        id: 'mercator',
        kind: LayerKind.VECTOR,
        features: [{ id: 1, geometry: SQUARE, properties: {} }],
      },
      { projection: 'EPSG:3857' }
    );

    const geometry = layer.getSource().getFeatures()[0].getGeometry();
    const [x, y] = geometry.getFlatCoordinates();
    expect(Math.abs(x)).toBeGreaterThan(1e6);
    expect(Math.abs(y)).toBeGreaterThan(1e6);
  });

  it('U7 瓦片图层可正常构建', () => {
    const layer = createLayerFromSpec({
      id: 'base',
      kind: LayerKind.TILE,
      sourceType: 'xyz',
      url: 'https://tile.example.com/{z}/{x}/{y}.png',
    });
    expect(layer).toBeInstanceOf(TileLayer);
  });

  it('U8 栅格图层可正常构建', () => {
    const layer = createLayerFromSpec({
      id: 'imagery',
      kind: LayerKind.RASTER,
      sourceType: 'image-wms',
      url: 'https://example.com/wms',
    });
    expect(layer).toBeInstanceOf(ImageLayer);
  });

  it('U9 缺少 id 时报错', () => {
    expect(() => createLayerFromSpec({ kind: LayerKind.VECTOR })).toThrow(/缺少 id/);
  });

  it('U10 未覆盖的瓦片源类型明确报错而不是静默失败', () => {
    expect(() =>
      createLayerFromSpec({ id: 'w', kind: LayerKind.TILE, sourceType: 'wmts', url: 'x' })
    ).toThrow(/tileGrid/);
  });

  it('U11 未知图层类型报错', () => {
    expect(() => createLayerFromSpec({ id: 'x', kind: 'scene' })).toThrow(/不支持的图层类型/);
  });

  it('U12 显式 zIndex 优先于分组默认值', () => {
    const layer = createLayerFromSpec({
      id: 'custom',
      kind: LayerKind.VECTOR,
      groupType: LayerGroupType.BASE,
      zIndex: 42,
      features: [],
    });
    expect(layer.getZIndex()).toBe(42);
  });
});
