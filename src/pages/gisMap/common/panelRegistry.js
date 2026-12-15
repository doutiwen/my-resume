/**
 * 工具浮层互斥
 * 同一时刻只允许展开一个工具浮层（坐标定位/拾取、标注、出图、分析），
 * 打开新浮层时自动收起上一个，避免相互遮挡。
 */
let active = null;

/**
 * 展开浮层；若已有其他浮层展开，先让它收起
 * @param {string} id 浮层唯一标识
 * @param {() => void} close 收起该浮层的回调
 */
export function claimPanel(id, close) {
  if (active && active.id !== id) {
    const previous = active;
    // 先清空，避免被收起的浮层在回调里再次操作注册表
    active = null;
    previous.close?.();
  }
  active = { id, close };
}

/** 释放浮层占用；只有当前占用者才能释放 */
export function releasePanel(id) {
  if (active?.id === id) active = null;
}

/** 收起当前展开的浮层；没有展开时无副作用 */
export function closeActivePanel() {
  const current = active;
  active = null;
  current?.close?.();
}
