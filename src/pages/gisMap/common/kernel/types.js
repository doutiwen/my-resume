/**
 * 内核契约
 * 这是表现层与渲染引擎之间唯一的约定：
 * widgets / ToolTik / 分析结果上图都只依赖它，不直接 import 任何引擎 API
 */

/** 视图投影。geo 层统一用经纬度，内核负责与视图投影互转 */
export const ProjectionCode = {
  /** CGCS2000 地理坐标，数值与 WGS 84 经纬度等价 */
  EPSG_4490: 'EPSG:4490',
  EPSG_4326: 'EPSG:4326',
  EPSG_3857: 'EPSG:3857',
};

/** 渲染内核类型；当前只实现 openlayers */
export const KernelType = {
  OPENLAYERS: 'openlayers',
};

/** 图层类型（由原模块的 16 种收敛而来） */
export const LayerKind = {
  TILE: 'tile',
  RASTER: 'raster',
  VECTOR: 'vector',
  VECTOR_TILE: 'vector-tile',
};

/** 图层分组，决定叠放顺序：底图 → 业务 → 草图 → 顶层 → 分析 */
export const LayerGroupType = {
  BASE: 'BaseLayer',
  DEFAULT: 'DefaultLayer',
  SKETCH: 'SketchLayer',
  TOP: 'TopLayer',
  ANALYSIS: 'AnalysisLayer',
};

/** 分组默认层级，数值越大越靠上 */
export const GROUP_Z_INDEX = {
  [LayerGroupType.BASE]: 0,
  [LayerGroupType.DEFAULT]: 100,
  [LayerGroupType.SKETCH]: 200,
  [LayerGroupType.TOP]: 300,
  [LayerGroupType.ANALYSIS]: 400,
};

/** 挂件位置；引擎不提供 UI 系统，由 CSS 定位实现 */
export const WidgetPosition = {
  TOP_LEFT: 'top-left',
  TOP_RIGHT: 'top-right',
  BOTTOM_LEFT: 'bottom-left',
  BOTTOM_RIGHT: 'bottom-right',
};

/** 内核事件 */
export const KernelEvent = {
  CLICK: 'click',
  POINTER_MOVE: 'pointermove',
  VIEW_CHANGE: 'viewchange',
  /** 每一帧渲染完成后触发；用于需要跟随视图动画定位的 DOM（如标注气泡） */
  VIEW_RENDER: 'viewrender',
  RENDER_COMPLETE: 'rendercomplete',
};

/** 绘制类型，对应原模块 Draw/ 目录的五个工具 */
export const DrawType = {
  POINT: 'Point',
  LINE: 'LineString',
  POLYGON: 'Polygon',
  CIRCLE: 'Circle',
  RECTANGLE: 'Rectangle',
};

/**
 * 图层描述（内核入参）
 * @typedef {object} LayerSpec
 * @property {string} id                       唯一标识
 * @property {string} kind                     LayerKind 之一
 * @property {string} [sourceType]             tile 类细分：xyz / wms / wmts
 * @property {string} [url]                    服务地址或瓦片模板
 * @property {object} [params]                 WMS 等服务的请求参数
 * @property {object[]} [features]             矢量要素：{ id, geometry, properties }
 * @property {object|Function} [style]         样式描述或样式函数
 * @property {boolean} [visible]               是否可见，默认 true
 * @property {number} [opacity]                不透明度，默认 1
 * @property {number} [zIndex]                 层级；缺省按 groupType 推导
 * @property {string} [groupType]              LayerGroupType 之一
 * @property {object} [properties]             附加元数据，原样挂在图层上
 */

/**
 * 绘制会话
 * @typedef {object} DrawSession
 * @property {() => void} activate             开始绘制
 * @property {() => void} deactivate           结束并移除交互
 * @property {() => void} cancel               放弃当前未完成的草图
 * @property {(event: string, handler: Function) => () => void} on  订阅 complete
 * @property {() => void} destroy              释放
 */

/**
 * 渲染内核
 * 所有坐标对外都是经纬度 [lon, lat]，投影转换在内核内部完成
 * @typedef {object} MapKernel
 * @property {string} projection                      当前视图投影
 * @property {(spec: LayerSpec) => object|null} addLayer
 * @property {(id: string) => boolean} removeLayer
 * @property {(ids: string[]) => void} reorder          按 id 顺序重排，越大越靠上
 * @property {(id: string, visible: boolean) => void} setLayerVisible
 * @property {(id: string, opacity: number) => void} setLayerOpacity
 * @property {(id: string, style: object|Function) => void} setLayerStyle   动态改样式（分级设色、高亮）
 * @property {(id: string, clip: null|{side: 'left'|'right', ratio: number}) => void} setLayerClip  按视口比例裁剪（卷帘）
 * @property {(id: string) => object|null} getLayer
 * @property {(extent: number[]) => void} fitLonLatExtent   经纬度范围自适应
 * @property {(delta: number) => void} zoomBy
 * @property {(lonLat: [number, number], zoom?: number) => void} setCenter  定位到指定经纬度
 * @property {() => number[]} getLonLatExtent
 * @property {() => number} getZoom
 * @property {() => number[]} getSize                   视口像素尺寸 [width, height]
 * @property {() => number} getMetersPerPixel           视口中心处 1 像素对应的地面米数，供比例尺与出图使用
 * @property {(options?: {scale?: number, backgroundColor?: string}) => Promise<string>} toDataURL  按指定像素比导出视图位图（PNG dataURL）
 * @property {() => number} getRotation                 视图旋转角（弧度）
 * @property {(radians: number) => void} setRotation
 * @property {(event: string, handler: Function) => () => void} on
 * @property {(cursor: string) => void} setCursor
 * @property {(pixel: number[]) => [number, number]|null} screenToLonLat
 * @property {(lonLat: [number, number]) => number[]|null} lonLatToScreen
 * @property {(pixel: number[], options?: object) => object|null} pickFeatureAt
 * @property {(element: HTMLElement, position: string) => object} addWidget
 * @property {(type: string, options?: object) => DrawSession} createDrawSession
 * @property {() => void} destroy
 */
