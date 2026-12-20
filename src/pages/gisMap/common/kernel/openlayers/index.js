/**
 * OpenLayers 内核实现
 * 对外坐标一律经纬度，投影转换在这一层内部完成
 */
import OlMap from 'ol/Map.js';
import View from 'ol/View.js';
import { createDrawSession as createOlDrawSession } from './draw.js';
import { createLayerFromSpec, resolveStyle } from './layers.js';
import {
  isGeographic,
  lonLatExtentToView,
  lonLatToView,
  viewExtentToLonLat,
  viewToLonLat,
} from './projection.js';
import { KernelEvent, ProjectionCode, WidgetPosition } from '../types.js';

const DEFAULT_CENTER = [104, 35];
const DEFAULT_ZOOM = 4;

/** 赤道上 1 度经度对应的米数，用于经纬度视图的地面分辨率换算 */
const METERS_PER_DEGREE = 111319.49;

/** 契约事件 → OL 事件名 */
const EVENT_MAP = {
  [KernelEvent.CLICK]: 'click',
  [KernelEvent.POINTER_MOVE]: 'pointermove',
  [KernelEvent.VIEW_CHANGE]: 'moveend',
  // 每一帧渲染后都会触发，覆盖平移动画的过程
  [KernelEvent.VIEW_RENDER]: 'postrender',
  [KernelEvent.RENDER_COMPLETE]: 'rendercomplete',
};

/** 挂件位置的内联样式；这样 addWidget 不依赖任何外部 CSS */
const WIDGET_STYLE = {
  [WidgetPosition.TOP_LEFT]: { top: '16px', left: '16px' },
  [WidgetPosition.TOP_RIGHT]: { top: '16px', right: '16px' },
  [WidgetPosition.BOTTOM_LEFT]: { bottom: '16px', left: '16px' },
  [WidgetPosition.BOTTOM_RIGHT]: { bottom: '16px', right: '16px' },
};

/**
 * 创建 OpenLayers 内核
 * @param {{ container: HTMLElement, projection?: string, center?: number[], zoom?: number }} options
 */
export function createOpenLayersKernel(options = {}) {
  const container = options.container;
  if (!container) throw new Error('OpenLayers 内核需要 container');

  const projection = options.projection ?? ProjectionCode.EPSG_4326;
  // CGCS2000 与 WGS 84 经纬度等价：内核对外保留 4490 标签，
  // OpenLayers 内部复用内置的 EPSG:4326，避免依赖外部 proj4 注册
  const viewProjection =
    projection === ProjectionCode.EPSG_4490 ? ProjectionCode.EPSG_4326 : projection;

  const view = new View({
    projection: viewProjection,
    center: lonLatToView(options.center ?? DEFAULT_CENTER, projection),
    zoom: options.zoom ?? DEFAULT_ZOOM,
    // 经纬度视图的缩放层级不是整数，关掉分辨率约束才能平滑缩放
    constrainResolution: false,
  });

  const map = new OlMap({
    target: container,
    layers: [],
    view,
    // OL 没有挂件系统，控件全部由 CSS 定位实现
    controls: [],
  });

  /** id → { layer, spec } */
  const layerRegistry = new Map();
  /** 已挂载的挂件包装元素 */
  const widgetRegistry = new Map();

  /** 给图层挂上卷帘裁剪；裁剪描述存下来，导出位图时可以临时摘掉再恢复 */
  function attachClip(entry, clip) {
    const layer = entry.layer;
    const side = clip.side ?? 'left';

    // 在图层绘制前裁剪画布区域：这是卷帘的核心，OL 没有现成组件
    const onPreRender = (event) => {
      const context = event.context;
      const [width, height] = event.frameState.size;
      const ratio = Math.max(0, Math.min(1, clip.ratio ?? 0.5));
      const dividerX = Math.round(width * ratio);
      const startX = side === 'left' ? 0 : dividerX;
      const clipWidth = side === 'left' ? dividerX : width - dividerX;

      context.save();
      context.beginPath();
      context.rect(startX, 0, Math.max(0, clipWidth), height);
      context.clip();
    };

    const onPostRender = (event) => {
      event.context.restore();
    };

    layer.on('prerender', onPreRender);
    layer.on('postrender', onPostRender);
    layer.changed();

    entry.clipSpec = clip;
    entry.clipOff = () => {
      layer.un('prerender', onPreRender);
      layer.un('postrender', onPostRender);
      entry.clipSpec = null;
      layer.changed();
    };
  }

  /** 导出前临时撤销所有裁剪；返回值用于事后恢复 */
  function suspendClips() {
    const suspended = [];
    for (const [id, entry] of layerRegistry) {
      if (!entry.clipOff) continue;
      suspended.push({ id, entry, clip: entry.clipSpec });
      entry.clipOff();
      entry.clipOff = null;
    }
    return suspended;
  }

  /** 恢复导出前撤销的裁剪；图层已被移除时跳过 */
  function resumeClips(suspended) {
    for (const { id, entry, clip } of suspended) {
      if (clip && layerRegistry.get(id) === entry) attachClip(entry, clip);
    }
  }

  return {
    projection,
    map,
    view,

    // ---------- 图层 ----------
    addLayer(spec) {
      if (!spec?.id) throw new Error('图层描述缺少 id');
      // 同 id 重复添加时先移除，避免出现同名图层
      if (layerRegistry.has(spec.id)) this.removeLayer(spec.id);

      const layer = createLayerFromSpec(spec, { projection: viewProjection });
      map.addLayer(layer);
      layerRegistry.set(spec.id, { layer, spec });
      return layer;
    },

    removeLayer(id) {
      const entry = layerRegistry.get(id);
      if (!entry) return false;
      // 移除前先撤掉裁剪，避免闭包持有已销毁的图层
      if (entry.clipOff) {
        entry.clipOff();
        entry.clipOff = null;
      }
      map.removeLayer(entry.layer);
      layerRegistry.delete(id);
      return true;
    },

    /** 按传入顺序重设层级，越靠后越靠上 */
    reorder(ids) {
      (ids ?? []).forEach((id, index) => {
        const entry = layerRegistry.get(id);
        if (entry) entry.layer.setZIndex(index);
      });
    },

    setLayerVisible(id, visible) {
      layerRegistry.get(id)?.layer.setVisible(Boolean(visible));
    },

    setLayerOpacity(id, opacity) {
      layerRegistry.get(id)?.layer.setOpacity(opacity);
    },

    /** 动态改样式；分级设色、图例联动、选中高亮都走这条路 */
    setLayerStyle(id, style) {
      layerRegistry.get(id)?.layer.setStyle(resolveStyle(style));
    },

    /**
     * 按视口比例裁剪图层，用于卷帘对比
     * @param {string} id
     * @param {null|{ side: 'left'|'right', ratio: number }} clip 传 null 取消裁剪
     */
    setLayerClip(id, clip) {
      const entry = layerRegistry.get(id);
      if (!entry) return;

      // 先撤销上一次的裁剪，避免事件越挂越多
      if (entry.clipOff) {
        entry.clipOff();
        entry.clipOff = null;
      }
      if (!clip) return;

      attachClip(entry, clip);
    },

    getLayer(id) {
      return layerRegistry.get(id)?.layer ?? null;
    },

    listLayers() {
      return [...layerRegistry.keys()];
    },

    // ---------- 视图 ----------
    fitLonLatExtent(extent, padding = 40) {
      const target = lonLatExtentToView(extent, projection);
      if (!target) return;
      view.fit(target, { padding: [padding, padding, padding, padding], duration: 0 });
    },

    zoomBy(delta) {
      view.animate({ zoom: view.getZoom() + delta, duration: 200 });
    },

    /** 定位到指定经纬度，可选同时设置缩放级别 */
    setCenter(lonLat, zoom) {
      const center = lonLatToView(lonLat, projection);
      if (!center) return;
      const target = { center, duration: 300 };
      if (typeof zoom === 'number') target.zoom = zoom;
      view.animate(target);
    },

    getLonLatExtent() {
      const size = map.getSize();
      if (!size) return null;
      return viewExtentToLonLat(view.calculateExtent(size), projection);
    },

    getZoom() {
      return view.getZoom() ?? 0;
    },

    /** 视口像素尺寸；未完成布局时返回 [0, 0] */
    getSize() {
      return map.getSize() ?? [0, 0];
    },

    /**
     * 视口中心处 1 像素对应的地面米数
     * 4326 的分辨率单位是「度/像素」，3857 是投影米/像素，
     * 两种情况都要折算成地面米数；墨卡托在高纬度被放大 1/cosφ 倍，所以要乘 cosφ
     */
    getMetersPerPixel() {
      const resolution = view.getResolution();
      if (!Number.isFinite(resolution)) return 0;
      const center = viewToLonLat(view.getCenter(), projection);
      const latRad = ((center?.[1] ?? 0) * Math.PI) / 180;
      return isGeographic(projection)
        ? resolution * METERS_PER_DEGREE * Math.cos(latRad)
        : resolution * Math.cos(latRad);
    },

    /**
     * 导出当前视图位图
     * 做法是临时提高 pixelRatio 再重新渲染一次，拿到的是「按目标分辨率重绘」的位图，
     * 而不是把屏幕截图放大，因此出图不会糊
     * @param {{ scale?: number, backgroundColor?: string }} exportOptions
     * @returns {Promise<string>} PNG dataURL
     */
    async toDataURL(exportOptions = {}) {
      const scale = Math.max(1, exportOptions.scale ?? 2);
      const backgroundColor = exportOptions.backgroundColor ?? '#ffffff';
      const size = map.getSize();
      if (!size?.[0] || !size?.[1]) throw new Error('地图尚未完成布局，无法导出位图');

      const previousRatio = map.getPixelRatio();
      // 卷帘裁剪是 canvas 级的，导出前先摘掉，否则只能导出一半地图
      const suspendedClips = suspendClips();

      try {
        map.setPixelRatio(scale);

        // 等一次完整渲染：pixelRatio 变化后图层会被标记为脏数据，renderSync 会同步重绘
        await new Promise((resolve) => {
          let settled = false;
          const done = () => {
            if (settled) return;
            settled = true;
            resolve();
          };
          map.once('rendercomplete', done);
          map.renderSync();
          // 兜底：没有任何图层需要重绘时 rendercomplete 不会触发；
          // 栅格重投影（如 4326 下的卫星影像）较慢，留足重绘时间
          setTimeout(done, 1200);
        });

        const mapCanvas = document.createElement('canvas');
        mapCanvas.width = Math.round(size[0] * scale);
        mapCanvas.height = Math.round(size[1] * scale);
        const context = mapCanvas.getContext('2d');
        context.fillStyle = backgroundColor;
        context.fillRect(0, 0, mapCanvas.width, mapCanvas.height);

        // 逐图层合成：每块画布的 transform 是「画布像素 → CSS 像素」，
        // 导出画布是 CSS 尺寸的 scale 倍，所以把矩阵整体放大 scale
        const layerCanvases = map.getViewport().querySelectorAll('.ol-layer canvas, canvas.ol-layer');
        for (const canvas of layerCanvases) {
          if (!canvas.width) continue;

          const opacity = canvas.parentNode?.style.opacity || canvas.style.opacity;
          context.globalAlpha = opacity ? Number(opacity) : 1;

          let matrix = null;
          const transform = canvas.style.transform;
          if (transform) {
            matrix = transform.match(/^matrix\(([^()]*)\)$/)?.[1].split(',').map(Number) ?? null;
          }
          if (!matrix) {
            const cssWidth = parseFloat(canvas.style.width) || size[0];
            const cssHeight = parseFloat(canvas.style.height) || size[1];
            matrix = [cssWidth / canvas.width, 0, 0, cssHeight / canvas.height, 0, 0];
          }
          context.setTransform(
            matrix[0] * scale,
            matrix[1] * scale,
            matrix[2] * scale,
            matrix[3] * scale,
            matrix[4] * scale,
            matrix[5] * scale
          );
          context.drawImage(canvas, 0, 0);
        }

        context.setTransform(1, 0, 0, 1, 0, 0);
        context.globalAlpha = 1;

        return mapCanvas.toDataURL('image/png');
      } finally {
        // 先恢复卷帘裁剪，再还原屏幕渲染倍率，保证页面上的裁剪效果不丢
        resumeClips(suspendedClips);
        map.setPixelRatio(previousRatio);
        map.renderSync();
      }
    },

    /** 视图旋转角（弧度） */
    getRotation() {
      return view.getRotation() ?? 0;
    },

    /** 设置视图旋转角；传 0 即复位指北 */
    setRotation(radians) {
      view.animate({ rotation: radians ?? 0, duration: 200 });
    },

    // ---------- 交互 ----------
    on(eventName, handler) {
      // 视图变化包含「平移缩放结束」与「旋转变化」两件事，统一成一个事件对外
      if (eventName === KernelEvent.VIEW_CHANGE) {
        map.on('moveend', handler);
        view.on('change:rotation', handler);
        return () => {
          map.un('moveend', handler);
          view.un('change:rotation', handler);
        };
      }

      const nativeName = EVENT_MAP[eventName] ?? eventName;
      map.on(nativeName, handler);
      return () => map.un(nativeName, handler);
    },

    setCursor(cursor) {
      map.getViewport().style.cursor = cursor ?? '';
    },

    screenToLonLat(pixel) {
      const coordinate = map.getCoordinateFromPixel(pixel);
      return coordinate ? viewToLonLat(coordinate, projection) : null;
    },

    lonLatToScreen(lonLat) {
      const coordinate = lonLatToView(lonLat, projection);
      return coordinate ? map.getPixelFromCoordinate(coordinate) : null;
    },

    /** 像素拾取要素；hitTolerance 对细线和小面很关键，layerFilter 用于只拾取指定图层 */
    pickFeatureAt(pixel, pickOptions = {}) {
      return map.forEachFeatureAtPixel(pixel, (feature) => feature, {
        hitTolerance: pickOptions.hitTolerance ?? 4,
        layerFilter: pickOptions.layerFilter,
      }) ?? null;
    },

    // ---------- 挂件 ----------
    addWidget(element, position = WidgetPosition.TOP_RIGHT) {
      const wrapper = document.createElement('div');
      wrapper.style.position = 'absolute';
      wrapper.style.zIndex = '10';
      Object.assign(wrapper.style, WIDGET_STYLE[position] ?? WIDGET_STYLE[WidgetPosition.TOP_RIGHT]);
      wrapper.appendChild(element);
      map.getViewport().appendChild(wrapper);
      widgetRegistry.set(element, wrapper);

      return {
        element,
        wrapper,
        remove: () => {
          wrapper.remove();
          widgetRegistry.delete(element);
        },
      };
    },

    // ---------- 绘制 ----------
    /** 传入 layerId 时，绘制结果直接写入该图层，调用方无需接触 source */
    createDrawSession(drawType, drawOptions = {}) {
      const { layerId, ...rest } = drawOptions;
      const source = layerId ? layerRegistry.get(layerId)?.layer?.getSource() : undefined;
      return createOlDrawSession({ map, drawType, projection: viewProjection, source, ...rest });
    },

    // ---------- 生命周期 ----------
    destroy() {
      for (const wrapper of widgetRegistry.values()) wrapper.remove();
      widgetRegistry.clear();
      layerRegistry.clear();
      map.setTarget(undefined);
      map.dispose();
    },

    /** 内部判断，供上层做投影相关分支 */
    isGeographic() {
      return isGeographic(projection);
    },
  };
}
