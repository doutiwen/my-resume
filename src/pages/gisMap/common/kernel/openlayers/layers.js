/**
 * 图层类型映射与构建
 * 这是引擎迁移的「施工图」：原模块 16 种图层类型收敛为 4 类 source
 */
import GeoJSON from 'ol/format/GeoJSON.js';
import MVT from 'ol/format/MVT.js';
import ImageLayer from 'ol/layer/Image.js';
import TileLayer from 'ol/layer/Tile.js';
import VectorLayer from 'ol/layer/Vector.js';
import VectorTileLayer from 'ol/layer/VectorTile.js';
import ImageWMS from 'ol/source/ImageWMS.js';
import TileWMS from 'ol/source/TileWMS.js';
import VectorSource from 'ol/source/Vector.js';
import VectorTileSource from 'ol/source/VectorTile.js';
import XYZ from 'ol/source/XYZ.js';
import CircleStyle from 'ol/style/Circle.js';
import Fill from 'ol/style/Fill.js';
import Stroke from 'ol/style/Stroke.js';
import Style from 'ol/style/Style.js';
import { GROUP_Z_INDEX, LayerGroupType, LayerKind, ProjectionCode } from '../types.js';

/**
 * 原模块 MapTypeEnum(16 种) → 新内核收敛类型
 * unsupported 标记表示当前契约尚未覆盖，迁移时需要单独处理
 */
export const LEGACY_TYPE_MAP = {
  TileLayer: { kind: LayerKind.TILE, sourceType: 'xyz' },
  WebTileLayer: { kind: LayerKind.TILE, sourceType: 'xyz' },
  GoTileLayer: { kind: LayerKind.TILE, sourceType: 'xyz' },
  CustomTileLayer: { kind: LayerKind.TILE, sourceType: 'xyz' },
  WMSLayer: { kind: LayerKind.TILE, sourceType: 'wms' },
  SuperMapTileWMS: { kind: LayerKind.TILE, sourceType: 'wms', unsupported: true },
  WMTSLayer: { kind: LayerKind.TILE, sourceType: 'wmts', unsupported: true },
  TianDituLayer: { kind: LayerKind.TILE, sourceType: 'wmts', unsupported: true },
  ImageryLayer: { kind: LayerKind.RASTER, sourceType: 'image-wms' },
  MapImageLayer: { kind: LayerKind.RASTER, sourceType: 'image-wms' },
  GeoJsonLayer: { kind: LayerKind.VECTOR },
  FeatureLayer: { kind: LayerKind.VECTOR },
  GraphicsLayer: { kind: LayerKind.VECTOR },
  VectorTileLayer: { kind: LayerKind.VECTOR_TILE },
  YJDVectorTileLayer: { kind: LayerKind.VECTOR_TILE },
  // OpenLayers 无三维图层，该能力由独立的 three.js 场景承担
  SceneLayer: { kind: 'unsupported' },
};

/** 把旧图层类型翻译成新契约的 kind 与 sourceType */
export function resolveLegacyType(legacyType) {
  return LEGACY_TYPE_MAP[legacyType] ?? null;
}

/** 样式：支持描述对象，也允许直接传渲染器专用函数 */
export function resolveStyle(style) {
  if (!style) return undefined;
  if (typeof style === 'function') return style;

  // 要素级配色：按属性字段取色时返回样式函数，
  // 每种颜色的样式实例缓存复用，避免每帧重复构造
  if (style.pointColorField) {
    const field = style.pointColorField;
    const cache = new Map();
    return (feature) => {
      const color = feature.get(field) ?? style.pointColor ?? '#ef4444';
      if (!cache.has(color)) {
        cache.set(color, resolveStyle({ ...style, pointColor: color, pointColorField: null }));
      }
      return cache.get(color);
    };
  }

  // 同一个样式同时描述点、面，图层里混合几何时都有效
  return new Style({
    fill: style.fillColor ? new Fill({ color: style.fillColor }) : undefined,
    stroke: style.strokeColor
      ? new Stroke({ color: style.strokeColor, width: style.strokeWidth ?? 1 })
      : undefined,
    image:
      style.pointColor || style.pointRadius
        ? new CircleStyle({
            radius: style.pointRadius ?? 6,
            fill: new Fill({ color: style.pointColor ?? '#ef4444' }),
            stroke: new Stroke({
              color: style.pointStrokeColor ?? '#ffffff',
              width: style.pointStrokeWidth ?? 2,
            }),
          })
        : undefined,
  });
}

/** 矢量要素 → OL Feature（dataProjection 固定 4326，与服务端无关） */
function readFeatures(features, projection) {
  if (!features?.length) return [];
  const collection = {
    type: 'FeatureCollection',
    features: features.map((feature, index) => ({
      type: 'Feature',
      id: feature.id ?? index,
      properties: feature.properties ?? {},
      geometry: feature.geometry,
    })),
  };
  return new GeoJSON().readFeatures(collection, {
    dataProjection: ProjectionCode.EPSG_4326,
    featureProjection: projection,
  });
}

function createTileLayer(spec, context = {}) {
  const sourceType = spec.sourceType ?? 'xyz';
  // 允许底图声明自己的原生投影（如卫星影像固定 3857），否则跟随视图投影
  const projection = spec.projection ?? context.projection ?? ProjectionCode.EPSG_4326;
  let source;

  if (sourceType === 'xyz') {
    source = new XYZ({
      url: spec.url,
      // 允许显式传 null：data URL 之类的场景不能带 crossOrigin
      crossOrigin: spec.crossOrigin === undefined ? 'anonymous' : spec.crossOrigin,
      // 关键：瓦片网格必须与视图投影一致，否则 4326 视图下瓦片不会显示
      projection,
    });
  } else if (sourceType === 'wms') {
    source = new TileWMS({ url: spec.url, params: { ...(spec.params ?? {}) } });
  } else {
    // WMTS 需要矩阵集与 tileGrid 配置，当前契约未覆盖，明确报错而不是静默失败
    throw new Error(`瓦片源类型 ${sourceType} 尚未纳入契约，需要 tileGrid 配置`);
  }

  return new TileLayer({ source });
}

function createRasterLayer(spec) {
  const sourceType = spec.sourceType ?? 'image-wms';
  if (sourceType !== 'image-wms') {
    throw new Error(`栅格源类型 ${sourceType} 尚未纳入契约`);
  }
  return new ImageLayer({ source: new ImageWMS({ url: spec.url, params: { ...(spec.params ?? {}) } }) });
}

function createVectorLayer(spec, projection) {
  const source = new VectorSource({ features: readFeatures(spec.features, projection) });
  return new VectorLayer({ source, style: resolveStyle(spec.style) });
}

function createVectorTileLayer(spec) {
  const source = new VectorTileSource({ url: spec.url, format: new MVT() });
  return new VectorTileLayer({ source, style: resolveStyle(spec.style) });
}

/** 统一的公共属性设置 */
function applyCommonProperties(layer, spec) {
  layer.set('id', spec.id);
  layer.set('groupType', spec.groupType ?? LayerGroupType.DEFAULT);
  layer.set('dataId', spec.id);
  if (spec.properties) layer.set('meta', spec.properties);

  layer.setVisible(spec.visible ?? true);
  layer.setOpacity(spec.opacity ?? 1);

  // 层级优先取显式 zIndex，否则按分组推导，保证叠放顺序稳定
  const groupZ = GROUP_Z_INDEX[spec.groupType ?? LayerGroupType.DEFAULT] ?? 0;
  layer.setZIndex(spec.zIndex ?? groupZ);
}

/**
 * 依据描述创建图层
 * @param {object} spec LayerSpec
 * @param {{ projection?: string }} context
 */
export function createLayerFromSpec(spec, context = {}) {
  if (!spec?.id) throw new Error('图层描述缺少 id');

  const projection = context.projection ?? ProjectionCode.EPSG_4326;
  const kind = spec.kind ?? LayerKind.VECTOR;

  let layer;
  switch (kind) {
    case LayerKind.TILE:
      layer = createTileLayer(spec, context);
      break;
    case LayerKind.RASTER:
      layer = createRasterLayer(spec);
      break;
    case LayerKind.VECTOR:
      layer = createVectorLayer(spec, projection);
      break;
    case LayerKind.VECTOR_TILE:
      layer = createVectorTileLayer(spec);
      break;
    default:
      throw new Error(`不支持的图层类型: ${kind}`);
  }

  applyCommonProperties(layer, spec);
  return layer;
}
