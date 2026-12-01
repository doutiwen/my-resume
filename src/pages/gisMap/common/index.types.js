/**
 * 原模块的图层类型枚举（16 种）
 * 现在只作为「迁移对照表」保留：渲染内核已收敛为 4 类 source，
 * 这份清单是 kernel/openlayers/layers.js 里 LEGACY_TYPE_MAP 的校验依据（见 layers.spec.js U1），
 * 生产代码不再引用它。
 */
export const MapTypeEnum = {
  GeoJsonLayer: 'GeoJsonLayer',
  ImageryLayer: 'ImageryLayer',
  TileLayer: 'TileLayer',
  CustomTileLayer: 'CustomTileLayer',
  FeatureLayer: 'FeatureLayer',
  VectorTileLayer: 'VectorTileLayer',
  SceneLayer: 'SceneLayer',
  MapImageLayer: 'MapImageLayer',
  GraphicsLayer: 'GraphicsLayer',
  WMSLayer: 'WMSLayer',
  WMTSLayer: 'WMTSLayer',
  SuperMapTileWMS: 'SuperMapTileWMS',
  TianDituLayer: 'TianDituLayer',
  WebTileLayer: 'WebTileLayer',
  YJDVectorTileLayer: 'YJDVectorTileLayer',
  GoTileLayer: 'GoTileLayer',
};
