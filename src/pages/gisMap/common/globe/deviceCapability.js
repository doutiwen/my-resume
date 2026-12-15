/**
 * 设备能力检测：决定是否允许进入 3D 地球，以及是否需要提示低端设备
 * 参数可注入，便于在单测里模拟浏览器环境
 */

/** 是否支持 WebGL2（Cesium 渲染的硬性前提） */
export function supportsWebGL2(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc?.createElement) return true;
  try {
    const canvas = doc.createElement('canvas');
    return Boolean(canvas.getContext?.('webgl2'));
  } catch {
    return false;
  }
}

/** 粗略判断低端设备：内存 <= 4GB 或逻辑核心 <= 2 */
export function isLowEndDevice(nav = typeof navigator !== 'undefined' ? navigator : null) {
  if (!nav) return false;
  const memory = Number(nav.deviceMemory);
  if (Number.isFinite(memory) && memory > 0 && memory <= 4) return true;
  const cores = Number(nav.hardwareConcurrency);
  if (Number.isFinite(cores) && cores > 0 && cores <= 2) return true;
  return false;
}
