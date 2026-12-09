/**
 * 交叉口补片
 *
 * 为什么需要补片
 *   每条道路是按横断面逐条放样的，到了路口，各方向的路面在节点处终止，
 *   但它们的横向边缘并不重合，中间会留下一个多边形的空洞。
 *   真实道路在路口是整体浇筑的一块路面（还要做渠化、转角半径），
 *   这里用"把路口周围各方向路面的边缘角点连成凸包"来近似这块路面。
 *
 * 做法
 *   1. 对每个节点，收集所有入射道路的方向与半宽
 *   2. 每条入射道路在节点处贡献两个角点：节点 ± 法线 × 半宽
 *   3. 对这些角点求二维凸包，略微外扩，得到路口面
 *
 * 为什么用凸包而不是布尔裁剪
 *   布尔并集最准确，但要处理自交、退化情况，实现成本远高于收益；
 *   凸包在四路口、T 型路口、错位路口下都能给出合理结果，
 *   而且天然是凸多边形，可以直接用扇形三角化。
 *
 * 双轨说明
 *   权宜：凸包近似
 *   真实做法：交叉口渠化设计（含转弯半径、导流岛、信号配时），
 *     路缘石在路口断开、人行横道处下沉，这些都不在本模块范围内
 *
 * 零 three.js 依赖，可整体搬进 Worker。
 */

export const DEFAULT_INTERSECTION_PARAMS = {
  // 少于两条路交汇就不算路口
  minIncidentRoads: 2,
  // 补片相对路面下沉的量，避免与路面共面产生 z-fighting
  patchDrop: 0.02,
  // 凸包外扩比例，保证完全盖住各方向路面之间留下的空隙
  expandRatio: 1.05,
};

/**
 * 二维凸包（Andrew 单调链）
 * @param {Array<[number, number]>} points
 * @returns {Array<[number, number]>}
 */
function convexHull(points) {
  if (points.length < 3) return points.slice();

  const sorted = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

  const lower = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 1e-9) {
      lower.pop();
    }
    lower.push(p);
  }

  const upper = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 1e-9) {
      upper.pop();
    }
    upper.push(p);
  }

  lower.pop();
  upper.pop();

  const hull = lower.concat(upper);
  return hull.length >= 3 ? hull : sorted;
}

/**
 * @param {object} options
 * @param {Array} options.nodes 路网节点（含 x / y / z）
 * @param {Array} options.roads 三维道路（含 fromIndex / toIndex / centerline / width）
 * @param {object} [options.params]
 * @returns {Array} [{ nodeIndex, x, y, z, polygon: [[x,z]...] }]
 */
export function buildIntersections({ nodes, roads, params = {} }) {
  const cfg = { ...DEFAULT_INTERSECTION_PARAMS, ...params };

  // 每个节点收集入射道路贡献的角点
  const buckets = new Map();

  /**
   * 把一条道路在某一端的两个角点写入对应节点
   * @param {number} nodeIndex 端点节点下标
   * @param {number} thisX 该端点坐标
   * @param {number} thisZ
   * @param {number} otherX 另一端坐标（用来求方向）
   * @param {number} otherZ
   * @param {number} halfWidth 该道路半宽
   */
  function addCorners(nodeIndex, thisX, thisZ, otherX, otherZ, halfWidth) {
    let dx = otherX - thisX;
    let dz = otherZ - thisZ;
    const len = Math.hypot(dx, dz);
    if (len < 1e-6) return;
    dx /= len;
    dz /= len;

    // 水平法线
    const nx = -dz;
    const nz = dx;

    if (!buckets.has(nodeIndex)) buckets.set(nodeIndex, []);
    const list = buckets.get(nodeIndex);
    list.push([thisX + nx * halfWidth, thisZ + nz * halfWidth]);
    list.push([thisX - nx * halfWidth, thisZ - nz * halfWidth]);
  }

  for (const road of roads) {
    const pts = road.centerline;
    if (!pts || pts.length < 2) continue;

    const head = pts[0];
    const tail = pts[pts.length - 1];
    const halfWidth = road.width / 2;

    addCorners(road.fromIndex, head[0], head[2], tail[0], tail[2], halfWidth);
    addCorners(road.toIndex, tail[0], tail[2], head[0], head[2], halfWidth);
  }

  const intersections = [];

  for (const [nodeIndex, corners] of buckets) {
    const node = nodes[nodeIndex];
    if (!node) continue;

    // 只用角点数量判断：每条例路贡献 2 个角点
    if (corners.length < cfg.minIncidentRoads * 2) continue;

    let hull = convexHull(corners);
    if (hull.length < 3) continue;

    // 以质心为中心向外扩张，保证盖住路面之间的缝隙
    let cx = 0;
    let cz = 0;
    for (const p of hull) {
      cx += p[0];
      cz += p[1];
    }
    cx /= hull.length;
    cz /= hull.length;

    hull = hull.map((p) => [
      cx + (p[0] - cx) * cfg.expandRatio,
      cz + (p[1] - cz) * cfg.expandRatio,
    ]);

    intersections.push({
      nodeIndex,
      x: node.x,
      y: node.y - cfg.patchDrop,
      z: node.z,
      polygon: hull,
    });
  }

  return intersections;
}
