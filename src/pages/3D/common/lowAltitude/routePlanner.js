/**
 * 低空航路规划（单高度层 A*）
 *
 * 为什么是二维 A*：第一版所有航路固定在同一个高度层，
 *   同层避障是平面问题。起降点与需求点用垂直升降段接到层上，
 *   不需要三维体素，计算量和解释成本都低一个数量级。
 *
 * 三个关键约束：
 *   1. 八邻域，禁止贴角斜穿：两条正交邻格都可用才允许走对角，
 *      否则航路会从两栋楼的缝隙里"挤"过去，看起来像穿墙。
 *   2. 路径平滑：A* 出来的是锯齿，按视线可达做 string-pulling，
 *      把能直连的中间点全部删掉。
 *   3. 三维化：坪面 → 高度层 → 水平航路 → 需求点地面。
 *
 * 零 three.js 依赖，可整体搬进 Worker。
 */

/** 最小堆：A* 的开放列表，避免每次线性扫描 */
class MinHeap {
  constructor() {
    this.items = [];
  }

  push(item) {
    const items = this.items;
    items.push(item);
    let index = items.length - 1;
    while (index > 0) {
      const parent = (index - 1) >> 1;
      if (items[parent].f <= items[index].f) break;
      [items[parent], items[index]] = [items[index], items[parent]];
      index = parent;
    }
  }

  pop() {
    const items = this.items;
    const top = items[0];
    const last = items.pop();
    if (items.length === 0) return top;

    items[0] = last;
    let index = 0;
    for (;;) {
      const left = index * 2 + 1;
      const right = left + 1;
      let smallest = index;
      if (left < items.length && items[left].f < items[smallest].f) smallest = left;
      if (right < items.length && items[right].f < items[smallest].f) smallest = right;
      if (smallest === index) break;
      [items[smallest], items[index]] = [items[index], items[smallest]];
      index = smallest;
    }
    return top;
  }

  get size() {
    return this.items.length;
  }
}

/** 八方向代价：正交 1，对角 √2 */
const DIRECTIONS = [
  [1, 0, 1],
  [-1, 0, 1],
  [0, 1, 1],
  [0, -1, 1],
  [1, 1, Math.SQRT2],
  [1, -1, Math.SQRT2],
  [-1, 1, Math.SQRT2],
  [-1, -1, Math.SQRT2],
];

/** 八方向启发式（octile） */
function heuristic(ai, aj, bi, bj) {
  const dx = Math.abs(ai - bi);
  const dz = Math.abs(aj - bj);
  return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz);
}

/** 两个栅格点之间是否无遮挡（按半格步长采样） */
function lineFree(grid, a, b) {
  const distance = Math.hypot(b.x - a.x, b.z - a.z);
  const steps = Math.max(1, Math.ceil(distance / (grid.cellSize * 0.5)));
  for (let step = 1; step <= steps; step++) {
    const t = step / steps;
    const x = a.x + (b.x - a.x) * t;
    const z = a.z + (b.z - a.z) * t;
    if (grid.isBlockedWorld(x, z)) return false;
  }
  return true;
}

/** string-pulling：把能直连的中间点删掉 */
function smoothPath(grid, points) {
  if (points.length <= 2) return points;

  const result = [points[0]];
  let index = 0;
  while (index < points.length - 1) {
    let next = points.length - 1;
    for (; next > index + 1; next--) {
      if (lineFree(grid, points[index], points[next])) break;
    }
    result.push(points[next]);
    index = next;
  }
  return result;
}

/**
 * 规划一条航路
 * @param {object} grid createAirspaceGrid() 的产物
 * @param {{x:number,z:number}} start 起降点平面位置
 * @param {{x:number,z:number}} goal 需求点平面位置
 * @param {object} [options]
 * @param {number} [options.padY] 起降点坪面高度（为空则从高度层开始）
 * @param {number} [options.groundY] 需求点地面高度（为空则到高度层结束）
 * @returns {Array<{x:number,y:number,z:number}>|null} 三维航路点
 */
export function planRoute(grid, start, goal, options = {}) {
  const { padY = null, groundY = null } = options;

  const startCell = grid.nearestFree(start.x, start.z);
  const goalCell = grid.nearestFree(goal.x, goal.z);
  if (!startCell || !goalCell) return null;

  const { size } = grid;
  const total = size * size;
  const gScore = new Float32Array(total).fill(Infinity);
  const cameFrom = new Int32Array(total).fill(-1);
  const closed = new Uint8Array(total);
  const open = new MinHeap();

  const startIndex = startCell.j * size + startCell.i;
  const goalIndex = goalCell.j * size + goalCell.i;
  gScore[startIndex] = 0;
  open.push({
    index: startIndex,
    f: heuristic(startCell.i, startCell.j, goalCell.i, goalCell.j),
  });

  let found = false;
  while (open.size > 0) {
    const current = open.pop();
    if (closed[current.index]) continue;
    closed[current.index] = 1;

    if (current.index === goalIndex) {
      found = true;
      break;
    }

    const ci = current.index % size;
    const cj = (current.index - ci) / size;

    for (const [di, dj, cost] of DIRECTIONS) {
      const ni = ci + di;
      const nj = cj + dj;
      if (grid.isBlocked(ni, nj)) continue;

      // 禁止贴角：对角移动要求两个正交邻格都可用
      if (di !== 0 && dj !== 0) {
        if (grid.isBlocked(ci + di, cj) || grid.isBlocked(ci, cj + dj)) continue;
      }

      const nextIndex = nj * size + ni;
      if (closed[nextIndex]) continue;

      const tentative = gScore[current.index] + cost * grid.cellSize;
      if (tentative < gScore[nextIndex]) {
        gScore[nextIndex] = tentative;
        cameFrom[nextIndex] = current.index;
        open.push({
          index: nextIndex,
          f: tentative + heuristic(ni, nj, goalCell.i, goalCell.j) * grid.cellSize,
        });
      }
    }
  }

  if (!found) return null;

  // 回溯栅格路径
  const cells = [];
  let cursor = goalIndex;
  while (cursor !== -1) {
    cells.push(cursor);
    if (cursor === startIndex) break;
    cursor = cameFrom[cursor];
  }
  if (cells[cells.length - 1] !== startIndex) return null;
  cells.reverse();

  const points = cells.map((index) => {
    const i = index % size;
    const j = (index - i) / size;
    return { x: grid.toWorld(i), z: grid.toWorld(j) };
  });
  const smoothed = smoothPath(grid, points);

  // 三维化：坪面 → 航路高度（地面 + AGL）→ 水平航路 → 航路高度 → 地面
  const path = [];
  if (padY !== null) path.push({ x: start.x, y: padY, z: start.z });
  path.push({
    x: startCell.x,
    y: grid.flightY(startCell.x, startCell.z),
    z: startCell.z,
  });

  for (const point of smoothed) {
    const last = path[path.length - 1];
    if (Math.hypot(point.x - last.x, point.z - last.z) < 0.1) continue;
    path.push({ x: point.x, y: grid.flightY(point.x, point.z), z: point.z });
  }

  path.push({
    x: goalCell.x,
    y: grid.flightY(goalCell.x, goalCell.z),
    z: goalCell.z,
  });
  if (groundY !== null) path.push({ x: goal.x, y: groundY, z: goal.z });

  // 去掉连续重复点（起降点正好在层上时会出现）
  return path.filter((point, index) => {
    if (index === 0) return true;
    const prev = path[index - 1];
    return Math.hypot(point.x - prev.x, point.y - prev.y, point.z - prev.z) > 0.01;
  });
}

/** 三维折线长度（米） */
export function pathLength3D(path) {
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    total += Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
  }
  return total;
}
