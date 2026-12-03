// 拖拽辅助：从事件中定位节点、计算落点下标、测量节点矩形
export const DND_MIME = 'application/x-lc-type';

// 向上查找最近的节点包裹层
export function getNodeIdFromEvent(event, rootEl) {
  const target = event.target;
  if (!target || !target.closest) return '';
  const el = target.closest('[data-lc-id]');
  if (!el || (rootEl && !rootEl.contains(el))) return '';
  return el.getAttribute('data-lc-id') || '';
}

/**
 * 测量节点可视矩形
 * 包裹层是 display:contents 没有盒子，需要合并子元素矩形
 */
export function measureNodeRect(nodeEl) {
  if (!nodeEl) return null;
  const children = [...nodeEl.children];
  if (!children.length) return null;
  let top = Infinity;
  let left = Infinity;
  let right = -Infinity;
  let bottom = -Infinity;
  for (const child of children) {
    const rect = child.getBoundingClientRect();
    if (!rect.width && !rect.height) continue;
    top = Math.min(top, rect.top);
    left = Math.min(left, rect.left);
    right = Math.max(right, rect.right);
    bottom = Math.max(bottom, rect.bottom);
  }
  if (top === Infinity) return null;
  return { top, left, right, bottom, width: right - left, height: bottom - top };
}

// 计算插入下标：指针落在某个子节点上半部分则插入到它之前
export function computeDropIndex(canvasEl, childIds, clientY) {
  let index = childIds.length;
  for (let i = 0; i < childIds.length; i += 1) {
    const el = canvasEl.querySelector(`[data-lc-id="${childIds[i]}"]`);
    const rect = measureNodeRect(el);
    if (!rect) continue;
    if (clientY < rect.top + rect.height / 2) {
      index = i;
      break;
    }
  }
  return index;
}

/**
 * 修正移动下标
 * 同一插槽内向下移动时，源节点先被摘除会让目标下标前移一位
 */
export function adjustMoveIndex({ sameSlot, sourceIndex, targetIndex }) {
  if (sameSlot && sourceIndex >= 0 && sourceIndex < targetIndex) return targetIndex - 1;
  return targetIndex;
}

// 取节点在画布内的相对位置，用于绘制选中框与插入线
export function rectToLocal(rect, containerEl) {
  const base = containerEl.getBoundingClientRect();
  return {
    left: rect.left - base.left + containerEl.scrollLeft,
    top: rect.top - base.top + containerEl.scrollTop,
    width: rect.width,
    height: rect.height,
  };
}
