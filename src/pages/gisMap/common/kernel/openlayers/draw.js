/**
 * 绘制会话
 * 对齐原模块 Draw/ 的 activate / deactivate / cancel 语义，
 * 底层换成 OL 的 Interaction 栈
 */
import Draw, { createBox } from 'ol/interaction/Draw.js';
import GeoJSON from 'ol/format/GeoJSON.js';
import Polygon from 'ol/geom/Polygon.js';
import { DrawType, ProjectionCode } from '../types.js';

const geojsonFormat = new GeoJSON();

/** 圆采样成多边形时的分段范围：太小不圆滑，太大浪费顶点 */
const MIN_CIRCLE_SEGMENTS = 32;
const MAX_CIRCLE_SEGMENTS = 128;
/** 未拿到视图分辨率时的默认分段数 */
const DEFAULT_CIRCLE_SEGMENTS = 64;

/**
 * 把椭圆的 OL Circle 采样成多边形几何
 * 采样在当前视图坐标系内完成，保证画出来的圆和采样后的面视觉一致；
 * 分段数按屏幕上的像素半径自适应，避免小圆顶点过密、大圆不够圆滑
 */
export function circleToPolygonGeometry(circle, resolution) {
  const center = circle.getCenter();
  const radius = circle.getRadius();

  let segments = DEFAULT_CIRCLE_SEGMENTS;
  if (Number.isFinite(resolution) && resolution > 0) {
    const radiusPx = radius / resolution;
    // 按每段约 4 像素弧长估算分段数
    segments = Math.ceil((2 * Math.PI * radiusPx) / 4);
  }
  segments = Math.max(MIN_CIRCLE_SEGMENTS, Math.min(MAX_CIRCLE_SEGMENTS, segments));

  const ring = [];
  for (let i = 0; i < segments; i += 1) {
    const angle = (2 * Math.PI * i) / segments;
    ring.push([center[0] + radius * Math.cos(angle), center[1] + radius * Math.sin(angle)]);
  }
  ring.push([...ring[0]]);
  return new Polygon([ring]);
}

/**
 * 把绘制结果统一成 GeoJSON 可直接表达的几何
 * 矩形由 createBox 产出的本来就是 Polygon；圆需要采样成 Polygon，
 * 否则 GeoJSON 写出的是空 GeometryCollection，既不能跨投影重绘也不能作为分析对象
 */
function normalizeDrawnGeometry(geometry, resolution) {
  if (geometry?.getType?.() === 'Circle') {
    return circleToPolygonGeometry(geometry, resolution);
  }
  return geometry;
}

/** 绘制类型 → OL 交互配置 */
function toInteractionOptions(type) {
  switch (type) {
    case DrawType.POINT:
      return { type: 'Point' };
    case DrawType.LINE:
      return { type: 'LineString' };
    case DrawType.POLYGON:
      return { type: 'Polygon' };
    case DrawType.CIRCLE:
      return { type: 'Circle' };
    case DrawType.RECTANGLE:
      // OL 没有矩形类型，用「圆 + createBox」实现
      return { type: 'Circle', geometryFunction: createBox() };
    default:
      throw new Error(`不支持的绘制类型: ${type}`);
  }
}

/**
 * 判断草图几何是否可用
 * 「结束」时会主动提交未完成的草图，这里挡掉点太少或半径为 0 的无效图形
 */
function isUsableGeometry(geometry) {
  if (!geometry) return false;
  const type = geometry.getType();
  if (type === 'LineString') {
    return geometry.getCoordinates().length >= 2;
  }
  if (type === 'Polygon') {
    const ring = geometry.getCoordinates()[0] ?? [];
    // 闭合环至少 4 个坐标：3 个不同顶点 + 闭合点
    return ring.length >= 4;
  }
  if (type === 'Circle') {
    return (geometry.getRadius?.() ?? 0) > 0;
  }
  return true;
}

/**
 * 创建绘制会话
 * @param {{
 *   map: object,                     OL 地图实例
 *   drawType: string,                DrawType 之一
 *   source?: object,                 绘制结果写入的 VectorSource
 *   projection?: string,
 *   style?: object|Function
 * }} options
 */
export function createDrawSession(options = {}) {
  const { map, drawType, source, style } = options;
  const projection = options.projection ?? ProjectionCode.EPSG_4326;

  let interaction = null;
  const listeners = [];

  function emit(eventName, payload) {
    for (const listener of listeners) {
      if (listener.eventName === eventName) listener.handler(payload);
    }
  }

  function attach() {
    if (interaction) return;
    interaction = new Draw({ ...toInteractionOptions(drawType), source, style });

    interaction.on('drawstart', () => emit('start', {}));
    interaction.on('drawend', (event) => {
      const rawGeometry = event.feature.getGeometry();

      // 主动结束时提交的草稿可能点数不够，丢弃无效几何，避免留下空要素或 0 值结果
      if (!isUsableGeometry(rawGeometry)) {
        // drawend 触发时要素还没写入 source，延迟一拍再移除
        queueMicrotask(() => source?.removeFeature(event.feature));
        return;
      }

      // 圆采样为多边形后再写回要素，保证图层里留存的也是标准 GeoJSON 几何
      const resolution = map.getView?.()?.getResolution?.();
      const geometry = normalizeDrawnGeometry(rawGeometry, resolution);
      if (geometry !== rawGeometry) event.feature.setGeometry(geometry);

      // 统一输出经纬度几何，供 geo 层与分析层直接消费
      emit('complete', {
        feature: event.feature,
        geometry: geometry
          ? geojsonFormat.writeGeometryObject(geometry, {
              dataProjection: ProjectionCode.EPSG_4326,
              featureProjection: projection,
            })
          : null,
      });
    });

    map.addInteraction(interaction);
  }

  function detach() {
    if (!interaction) return;
    // abortDrawing 会丢掉尚未完成的草图
    interaction.abortDrawing?.();
    map.removeInteraction(interaction);
    interaction = null;
  }

  return {
    /** 开始绘制 */
    activate() {
      attach();
    },

    /**
     * 提交当前未完成的草图
     * @returns {'empty'|'invalid'|'ok'} 没有草图 / 点数不足 / 已提交
     */
    finish() {
      if (!interaction) return 'empty';
      const feature = interaction.finishDrawing?.();
      if (!feature) return 'empty';
      return isUsableGeometry(feature.getGeometry()) ? 'ok' : 'invalid';
    },

    /** 结束绘制并移除交互 */
    deactivate() {
      detach();
    },

    /** 取消当前未完成的草图 */
    cancel() {
      interaction?.abortDrawing?.();
    },

    /** 订阅事件，返回取消订阅函数 */
    on(eventName, handler) {
      const listener = { eventName, handler };
      listeners.push(listener);
      return () => {
        const index = listeners.indexOf(listener);
        if (index > -1) listeners.splice(index, 1);
      };
    },

    destroy() {
      detach();
      listeners.length = 0;
    },
  };
}
