/**
 * 绘制会话
 * 对齐原模块 Draw/ 的 activate / deactivate / cancel 语义，
 * 底层换成 OL 的 Interaction 栈
 */
import Draw, { createBox } from 'ol/interaction/Draw.js';
import GeoJSON from 'ol/format/GeoJSON.js';
import { DrawType, ProjectionCode } from '../types.js';

const geojsonFormat = new GeoJSON();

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
      // 统一输出经纬度几何，供 geo 层与分析层直接消费
      const geometry = event.feature.getGeometry();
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
