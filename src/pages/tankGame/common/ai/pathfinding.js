import { CONFIG } from '../config.js';
import { circleIntersectsAabb, segmentBlocked } from '../utils/geometry.js';

/**
 * 粗网格 A*。
 * 坦克不需要 NavMesh 级别的精度，1.5 米网格足够绕过掩体。
 */
export function buildNavGrid({
  cellSize = CONFIG.ai.navCellSize,
  agentRadius = CONFIG.ai.navAgentRadius,
} = {}) {
  const half = CONFIG.arena.halfSize - CONFIG.arena.wallThickness;
  const cols = Math.ceil((half * 2) / cellSize);
  const rows = cols;
  const blocked = new Uint8Array(cols * rows);
  const obstacles = CONFIG.arena.obstacles;

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x = -half + col * cellSize + cellSize / 2;
      const z = -half + row * cellSize + cellSize / 2;
      const isBlocked = obstacles.some((obstacle) =>
        circleIntersectsAabb(x, z, agentRadius, obstacle),
      );
      if (isBlocked) blocked[row * cols + col] = 1;
    }
  }

  return { cellSize, half, cols, rows, blocked, agentRadius };
}

export function findPath(
  grid,
  startX,
  startZ,
  endX,
  endZ,
  obstacles = CONFIG.arena.obstacles,
) {
  const startCell = nearestFreeCell(grid, worldToCell(grid, startX, startZ));
  const endCell = nearestFreeCell(grid, worldToCell(grid, endX, endZ));
  if (!startCell || !endCell) return [];

  const startIndex = startCell.row * grid.cols + startCell.col;
  const goalIndex = endCell.row * grid.cols + endCell.col;

  const padding = grid.agentRadius ?? 0.1;

  if (startIndex === goalIndex) {
    return segmentBlocked(startX, startZ, endX, endZ, obstacles, padding)
      ? []
      : [{ x: endX, z: endZ }];
  }

  const total = grid.cols * grid.rows;
  const gScore = new Float32Array(total).fill(Infinity);
  const cameFrom = new Int32Array(total).fill(-1);
  const closed = new Uint8Array(total);
  const open = new MinHeap();

  gScore[startIndex] = 0;
  open.push({
    index: startIndex,
    f: heuristic(grid, startCell.col, startCell.row, endCell.col, endCell.row),
  });

  const directions = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, 1],
    [1, 1, Math.SQRT2],
    [1, -1, Math.SQRT2],
    [-1, 1, Math.SQRT2],
    [-1, -1, Math.SQRT2],
  ];

  while (open.size > 0) {
    const current = open.pop();
    const currentIndex = current.index;
    if (closed[currentIndex]) continue;
    if (currentIndex === goalIndex) break;

    closed[currentIndex] = 1;
    const col = currentIndex % grid.cols;
    const row = Math.floor(currentIndex / grid.cols);

    for (const [dc, dr, cost] of directions) {
      const nc = col + dc;
      const nr = row + dr;
      if (!isWalkable(grid, nc, nr)) continue;

      // 斜向移动不能穿过两个阻塞格子的夹角
      if (dc !== 0 && dr !== 0) {
        if (!isWalkable(grid, col + dc, row) || !isWalkable(grid, col, row + dr)) {
          continue;
        }
      }

      const nextIndex = nr * grid.cols + nc;
      if (closed[nextIndex]) continue;

      const tentative = gScore[currentIndex] + cost;
      if (tentative >= gScore[nextIndex]) continue;

      gScore[nextIndex] = tentative;
      cameFrom[nextIndex] = currentIndex;
      open.push({
        index: nextIndex,
        f: tentative + heuristic(grid, nc, nr, endCell.col, endCell.row),
      });
    }
  }

  if (cameFrom[goalIndex] === -1) return [];

  const points = [];
  let cursor = goalIndex;
  let guard = 0;

  while (cursor !== startIndex && cursor !== -1 && guard < total) {
    const col = cursor % grid.cols;
    const row = Math.floor(cursor / grid.cols);
    points.push(cellToWorld(grid, col, row));
    cursor = cameFrom[cursor];
    guard++;
  }

  points.reverse();

  const last = points[points.length - 1];
  if (last && !segmentBlocked(last.x, last.z, endX, endZ, obstacles, padding)) {
    points.push({ x: endX, z: endZ });
  }

  return smoothPath(points, obstacles, padding);
}

export function smoothPath(points, obstacles = CONFIG.arena.obstacles, padding = 0.1) {
  if (points.length <= 1) return points;

  const result = [points[0]];
  let current = 0;

  while (current < points.length - 1) {
    let next = points.length - 1;
    for (; next > current + 1; next--) {
      if (
        !segmentBlocked(
          points[current].x,
          points[current].z,
          points[next].x,
          points[next].z,
          obstacles,
          padding,
        )
      ) {
        break;
      }
    }
    result.push(points[next]);
    current = next;
  }

  return result;
}

export function worldToCell(grid, x, z) {
  const col = Math.floor((x + grid.half) / grid.cellSize);
  const row = Math.floor((z + grid.half) / grid.cellSize);
  return {
    col: Math.max(0, Math.min(grid.cols - 1, col)),
    row: Math.max(0, Math.min(grid.rows - 1, row)),
  };
}

export function cellToWorld(grid, col, row) {
  return {
    x: -grid.half + col * grid.cellSize + grid.cellSize / 2,
    z: -grid.half + row * grid.cellSize + grid.cellSize / 2,
  };
}

function isWalkable(grid, col, row) {
  if (col < 0 || row < 0 || col >= grid.cols || row >= grid.rows) return false;
  return grid.blocked[row * grid.cols + col] === 0;
}

function nearestFreeCell(grid, cell) {
  if (isWalkable(grid, cell.col, cell.row)) return cell;

  const total = grid.cols * grid.rows;
  const visited = new Uint8Array(total);
  const queue = [{ col: cell.col, row: cell.row }];
  visited[cell.row * grid.cols + cell.col] = 1;

  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    if (isWalkable(grid, current.col, current.row)) return current;

    for (const [dc, dr] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const col = current.col + dc;
      const row = current.row + dr;
      if (col < 0 || row < 0 || col >= grid.cols || row >= grid.rows) continue;
      const index = row * grid.cols + col;
      if (visited[index]) continue;
      visited[index] = 1;
      queue.push({ col, row });
    }
  }

  return null;
}

function heuristic(grid, col, row, goalCol, goalRow) {
  const dx = Math.abs(col - goalCol);
  const dz = Math.abs(row - goalRow);
  return dx + dz + (Math.SQRT2 - 2) * Math.min(dx, dz);
}

class MinHeap {
  constructor() {
    this.items = [];
  }

  get size() {
    return this.items.length;
  }

  push(item) {
    this.items.push(item);
    this.bubbleUp(this.items.length - 1);
  }

  pop() {
    const top = this.items[0];
    const last = this.items.pop();

    if (this.items.length > 0 && last) {
      this.items[0] = last;
      this.sinkDown(0);
    }

    return top;
  }

  bubbleUp(index) {
    let current = index;
    while (current > 0) {
      const parent = (current - 1) >> 1;
      if (this.items[parent].f <= this.items[current].f) break;
      [this.items[parent], this.items[current]] = [
        this.items[current],
        this.items[parent],
      ];
      current = parent;
    }
  }

  sinkDown(index) {
    let current = index;

    while (true) {
      const left = current * 2 + 1;
      const right = left + 1;
      let smallest = current;

      if (left < this.items.length && this.items[left].f < this.items[smallest].f) {
        smallest = left;
      }
      if (right < this.items.length && this.items[right].f < this.items[smallest].f) {
        smallest = right;
      }
      if (smallest === current) break;

      [this.items[current], this.items[smallest]] = [
        this.items[smallest],
        this.items[current],
      ];
      current = smallest;
    }
  }
}
