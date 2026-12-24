// 文本插入点：属性面板的文本控件记录光标，数据源向导据此把字段插到用户正在写的位置
// 只保留最近一次，够用且不会积累状态；跨节点切换时按 nodeId 校验，避免用错位置
let point = null;

export function rememberInsertionPoint(next) {
  if (!next || !next.nodeId) return;
  point = {
    nodeId: String(next.nodeId),
    field: String(next.field || ''),
    start: next.start,
    end: next.end,
  };
}

// 只接受同一节点同一字段的插入点；没有记录时返回 null，调用方回落到追加
export function getInsertionPoint(nodeId, field) {
  if (!point || !nodeId) return null;
  if (point.nodeId !== String(nodeId)) return null;
  if (field && point.field !== String(field)) return null;
  return { start: point.start, end: point.end };
}

// 文本控件用的上报处理器：ownerId 由属性面板注入到字段上
export function trackInsertion(field) {
  return (event) => {
    const target = event?.target;
    if (!field?.ownerId || typeof target?.selectionStart !== 'number') return;
    rememberInsertionPoint({
      nodeId: field.ownerId,
      field: field.name,
      start: target.selectionStart,
      end: target.selectionEnd,
    });
  };
}
