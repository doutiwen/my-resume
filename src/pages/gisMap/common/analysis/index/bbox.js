/**
 * 包围盒基础运算
 * 索引层只处理 bbox 与 id，不持有几何对象，因此这些运算必须足够廉价
 */

/** 空包围盒（用于求并的初始值） */
export const EMPTY_BBOX = [Infinity, Infinity, -Infinity, -Infinity];

/** 包围盒是否为空 */
export function isEmptyBBox(bbox) {
  return !bbox || bbox[0] > bbox[2] || bbox[1] > bbox[3];
}

/** 包围盒面积；点或线状盒面积为 0 */
export function bboxArea(bbox) {
  if (isEmptyBBox(bbox)) return 0;
  return (bbox[2] - bbox[0]) * (bbox[3] - bbox[1]);
}

/** 两个包围盒是否相交（边界接触算相交） */
export function bboxIntersects(a, b) {
  return !(a[2] < b[0] || b[2] < a[0] || a[3] < b[1] || b[3] < a[1]);
}

/** outer 是否完全包含 inner */
export function bboxContains(outer, inner) {
  return outer[0] <= inner[0] && outer[1] <= inner[1] && outer[2] >= inner[2] && outer[3] >= inner[3];
}

/** 求并 */
export function bboxUnion(a, b) {
  if (isEmptyBBox(a)) return b.slice();
  if (isEmptyBBox(b)) return a.slice();
  return [
    Math.min(a[0], b[0]),
    Math.min(a[1], b[1]),
    Math.max(a[2], b[2]),
    Math.max(a[3], b[3]),
  ];
}

/** 中心点 */
export function bboxCenter(bbox) {
  return [(bbox[0] + bbox[2]) / 2, (bbox[1] + bbox[3]) / 2];
}

/** 并入某盒后面积增加量，R-tree 选择子树的核心指标 */
export function bboxEnlargement(current, added) {
  return bboxArea(bboxUnion(current, added)) - bboxArea(current);
}

/** 点到包围盒的距离；点在盒内返回 0 */
export function bboxDistance(point, bbox) {
  const dx = point[0] < bbox[0] ? bbox[0] - point[0] : point[0] > bbox[2] ? point[0] - bbox[2] : 0;
  const dy = point[1] < bbox[1] ? bbox[1] - point[1] : point[1] > bbox[3] ? point[1] - bbox[3] : 0;
  return Math.hypot(dx, dy);
}

/** 由一组带 bbox 的对象（索引项或节点）求整体包围盒 */
export function bboxFromChildren(children) {
  let result = EMPTY_BBOX;
  for (const child of children) {
    result = bboxUnion(result, child.bbox);
  }
  return result;
}

/** 把 id 按距离升序插入结果数组，并裁剪到 k 个 */
export function insertSorted(results, item, k) {
  let index = results.length;
  while (index > 0 && results[index - 1].distance > item.distance) index -= 1;
  results.splice(index, 0, item);
  if (results.length > k) results.length = k;
}
