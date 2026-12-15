/**
 * 地图交互工具的互斥协调
 * 同一时刻只允许一个工具占用地图左键（绘制、测量、标注、坐标拾取），
 * 新工具激活时先让上一个工具退出，避免一次点击被多个会话同时消费。
 */
let active = null;

/**
 * 激活工具；若已有其他工具在使用，先让它退出
 * @param {string} id 工具唯一标识
 * @param {() => void} stop 让该工具退出的回调
 */
export function activateTool(id, stop) {
  if (active && active.id !== id) {
    const previous = active;
    // 先清空，避免被停用的工具在回调里再次操作注册表
    active = null;
    previous.stop?.();
  }
  active = { id, stop };
}

/** 释放工具占用；只有当前占用者才能释放 */
export function releaseTool(id) {
  if (active?.id === id) active = null;
}
