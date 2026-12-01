/**
 * 均匀格网索引
 * 适用：点要素、分布较均匀、查询密集的场景
 * 不适用：尺寸差异极大的面要素（一个面可能压住大量格子，插入与查询都会退化）
 */
import { bboxDistance, bboxIntersects, insertSorted } from './bbox.js';

const DEFAULT_TARGET_CELLS = 256;

/**
 * 创建格网索引
 * @param {Array<{id: any, bbox: number[]}>} items
 * @param {{ targetCells?: number }} options
 */
export function createGridIndex(items = [], options = {}) {
  const targetCells = options.targetCells ?? DEFAULT_TARGET_CELLS;

  /** id → bbox */
  const boxes = new Map();
  /** "cx,cy" → Set<id> */
  const cells = new Map();

  let bounds = [0, 0, 1, 1];
  let cols = 1;
  let rows = 1;
  let cellW = 1;
  let cellH = 1;

  const clampIndex = (value, max) => Math.min(max, Math.max(0, value));
  const cellKey = (cx, cy) => `${cx},${cy}`;

  /** 坐标 → 格网行列，越界时夹到边界格 */
  function toCell(x, y) {
    return [
      clampIndex(Math.floor((x - bounds[0]) / cellW), cols - 1),
      clampIndex(Math.floor((y - bounds[1]) / cellH), rows - 1),
    ];
  }

  /** 覆盖某个 bbox 的所有格子 */
  function cellsOf(bbox) {
    const [x0, y0] = toCell(bbox[0], bbox[1]);
    const [x1, y1] = toCell(bbox[2], bbox[3]);
    const result = [];
    for (let cy = y0; cy <= y1; cy += 1) {
      for (let cx = x0; cx <= x1; cx += 1) result.push(cellKey(cx, cy));
    }
    return result;
  }

  /** 依据当前所有条目重算范围与格网尺寸 */
  function rebuild() {
    const list = [...boxes.values()];
    if (!list.length) {
      bounds = [0, 0, 1, 1];
      cols = 1;
      rows = 1;
      cellW = 1;
      cellH = 1;
      cells.clear();
      return;
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const b of list) {
      if (b[0] < minX) minX = b[0];
      if (b[1] < minY) minY = b[1];
      if (b[2] > maxX) maxX = b[2];
      if (b[3] > maxY) maxY = b[3];
    }
    // 退化范围（单点或一条线）需要给一个最小尺寸，避免除零
    const width = Math.max(maxX - minX, 1e-9);
    const height = Math.max(maxY - minY, 1e-9);
    bounds = [minX, minY, minX + width, minY + height];

    // 按长宽比分配行列，让格子尽量接近正方形
    // 长宽比必须夹紧：点要素在某一维跨度为 0 时，否则行列数会爆炸，
    // 进而让 nearest 的环扩张退化成平方级遍历
    const aspect = Math.min(16, Math.max(1 / 16, width / height));
    const maxPerAxis = Math.max(1, Math.round(4 * Math.sqrt(targetCells)));
    cols = Math.min(maxPerAxis, Math.max(1, Math.round(Math.sqrt(targetCells * aspect))));
    rows = Math.min(maxPerAxis, Math.max(1, Math.ceil(targetCells / cols)));
    cellW = width / cols;
    cellH = height / rows;

    cells.clear();
    for (const [id, bbox] of boxes) {
      for (const key of cellsOf(bbox)) {
        if (!cells.has(key)) cells.set(key, new Set());
        cells.get(key).add(id);
      }
    }
  }

  /** 收集环上的格子（切比雪夫距离恰好为 ring） */
  function ringCells(cx, cy, ring) {
    if (ring === 0) return [[cx, cy]];
    const result = [];
    for (let x = cx - ring; x <= cx + ring; x += 1) {
      for (let y = cy - ring; y <= cy + ring; y += 1) {
        // 只要最外圈
        if (Math.abs(x - cx) !== ring && Math.abs(y - cy) !== ring) continue;
        if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
        result.push([x, y]);
      }
    }
    return result;
  }

  const index = {
    get size() {
      return boxes.size;
    },

    get kind() {
      return 'grid';
    },

    /** 批量重建 */
    bulkLoad(list) {
      boxes.clear();
      for (const item of list || []) {
        if (item && Array.isArray(item.bbox)) boxes.set(item.id, item.bbox.slice());
      }
      rebuild();
      return index;
    },

    /** 插入；超出当前范围时整体重建，保证查询不漏 */
    insert(item) {
      if (!item || !Array.isArray(item.bbox)) return index;
      boxes.set(item.id, item.bbox.slice());
      const b = item.bbox;
      const outside =
        b[0] < bounds[0] || b[1] < bounds[1] || b[2] > bounds[2] || b[3] > bounds[3];
      if (outside) {
        rebuild();
      } else {
        for (const key of cellsOf(b)) {
          if (!cells.has(key)) cells.set(key, new Set());
          cells.get(key).add(item.id);
        }
      }
      return index;
    },

    /** 按 id 删除 */
    remove(id) {
      if (!boxes.has(id)) return false;
      boxes.delete(id);
      // 直接重建，避免逐格清理导致的残留
      rebuild();
      return true;
    },

    /** 包围盒范围查询 */
    search(bbox, filterFn) {
      const result = [];
      if (!bbox || !boxes.size) return result;

      const [c0x, c0y] = toCell(bbox[0], bbox[1]);
      const [c1x, c1y] = toCell(bbox[2], bbox[3]);
      const seen = new Set();

      for (let cy = c0y; cy <= c1y; cy += 1) {
        for (let cx = c0x; cx <= c1x; cx += 1) {
          const set = cells.get(cellKey(cx, cy));
          if (!set) continue;
          for (const id of set) {
            if (seen.has(id)) continue;
            seen.add(id);
            const itemBBox = boxes.get(id);
            if (!itemBBox || !bboxIntersects(itemBBox, bbox)) continue;
            if (filterFn && !filterFn({ id, bbox: itemBBox })) continue;
            result.push(id);
          }
        }
      }
      return result;
    },

    /** 最邻近查询：按环向外扩张，凑满 k 个即停 */
    nearest(point, k = 1, maxDistance = Infinity) {
      const result = [];
      if (!boxes.size) return result;

      const [cx0, cy0] = toCell(point[0], point[1]);
      const maxRing = Math.max(cols, rows);
      const seen = new Set();
      const minCellSize = Math.min(cellW, cellH);

      for (let ring = 0; ring <= maxRing; ring += 1) {
        // 该环任意格子到查询点的距离下界（保守取 (ring-1) 个格宽）
        const ringLowerBound = Math.max(0, ring - 1) * minCellSize;
        if (result.length >= k && ringLowerBound > result[result.length - 1].distance) break;

        for (const [cx, cy] of ringCells(cx0, cy0, ring)) {
          const set = cells.get(cellKey(cx, cy));
          if (!set) continue;
          for (const id of set) {
            if (seen.has(id)) continue;
            seen.add(id);
            const d = bboxDistance(point, boxes.get(id));
            if (d > maxDistance) continue;
            insertSorted(result, { id, distance: d }, k);
          }
        }
      }
      return result;
    },

    clear() {
      boxes.clear();
      cells.clear();
      rebuild();
    },
  };

  if (items.length) index.bulkLoad(items);
  return index;
}
