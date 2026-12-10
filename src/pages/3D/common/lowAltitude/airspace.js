/**
 * 低空空域栅格
 *
 * 把城市压成一张"该离地高度能不能飞"的二维栅格：
 *   · 航路高度 = 地面高度 + 离地高度（AGL），跟随地形起伏
 *   · 建筑顶面进入飞行带宽度的，按外扩安全缓冲后的占地标记为障碍
 *   · 禁飞区按圆形净空区标记
 *
 * 为什么用 AGL 而不是固定海拔：
 *   这座城有 40m 的城区和 296m 的山体，固定海拔会让航路在坡地上贴地飞行，
 *   甚至钻进山体。AGL 让航路始终离地 90m，地形起伏只影响高度，不影响可飞性。
 *
 * 只做单层二维栅格：同层内避障是平面问题，垂直方向只在起降点与需求点升降。
 *
 * 零 three.js 依赖，可整体搬进 Worker。
 */

import { pointInOBB } from './geo.js';

/**
 * @param {object} city dataSource.generateTile() 的产物
 * @param {object} [options]
 * @param {number} [options.layerAGL=90] 离地高度（米）
 * @param {number} [options.cellSize=10] 栅格边长（米）
 * @param {number} [options.clearance=12] 与建筑顶面的最小垂直净空
 * @param {number} [options.buffer=10] 建筑水平安全缓冲
 * @param {Array} [options.noFlyZones=[]] 禁飞区 { x, z, radius }
 */
export function createAirspaceGrid(city, options = {}) {
  const {
    layerAGL = 90,
    cellSize = 10,
    clearance = 12,
    buffer = 10,
    noFlyZones = [],
  } = options;

  const halfSize = city.halfSize || 1000;
  const size = Math.ceil((halfSize * 2) / cellSize) + 1;
  const origin = -halfSize;
  const blocked = new Uint8Array(size * size);

  const toCell = (value) =>
    Math.min(size - 1, Math.max(0, Math.round((value - origin) / cellSize)));
  const toWorld = (index) => origin + index * cellSize;
  const indexOf = (i, j) => j * size + i;

  /** 某点的航路高度：地面 + 离地高度 */
  const flightY = (x, z) => city.terrain.sampleHeight(x, z) + layerAGL;

  let blockedCells = 0;

  const blockCell = (i, j) => {
    const index = indexOf(i, j);
    if (blocked[index] === 0) {
      blocked[index] = 1;
      blockedCells++;
    }
  };

  // 1. 禁飞区：圆形净空区
  for (const zone of noFlyZones) {
    const radius = zone.radius + buffer;
    const minX = toCell(zone.x - radius);
    const maxX = toCell(zone.x + radius);
    const minZ = toCell(zone.z - radius);
    const maxZ = toCell(zone.z + radius);
    for (let j = minZ; j <= maxZ; j++) {
      const z = toWorld(j);
      for (let i = minX; i <= maxX; i++) {
        const x = toWorld(i);
        const dx = x - zone.x;
        const dz = z - zone.z;
        if (dx * dx + dz * dz <= radius * radius) blockCell(i, j);
      }
    }
  }

  // 2. 建筑：按"各自地面 + AGL"判断顶面是否进入飞行带
  for (const building of city.buildings || []) {
    const cruiseY = flightY(building.center[0], building.center[1]);
    const top = building.baseY + building.height;

    // 整栋都在航路高度之上：飞行层从它下面过，不构成障碍
    if (building.baseY > cruiseY) continue;
    // 顶面 + 净空仍在航路高度之下：可以从上方飞过
    if (top + clearance <= cruiseY) continue;

    const radius = Math.hypot(building.width, building.depth) / 2 + buffer;
    const minX = toCell(building.center[0] - radius);
    const maxX = toCell(building.center[0] + radius);
    const minZ = toCell(building.center[1] - radius);
    const maxZ = toCell(building.center[1] + radius);

    for (let j = minZ; j <= maxZ; j++) {
      const z = toWorld(j);
      for (let i = minX; i <= maxX; i++) {
        const x = toWorld(i);
        if (pointInOBB(building, x, z, buffer)) blockCell(i, j);
      }
    }
  }

  const isBlocked = (i, j) => {
    if (i < 0 || j < 0 || i >= size || j >= size) return true;
    return blocked[indexOf(i, j)] === 1;
  };

  /**
   * 找离目标最近的可用栅格
   * 起降点/需求点的落点可能被建筑外扩缓冲覆盖，先螺旋向外找一格。
   */
  const nearestFree = (x, z, maxRadius = 12) => {
    const ci = toCell(x);
    const cj = toCell(z);
    if (!isBlocked(ci, cj)) return { i: ci, j: cj, x: toWorld(ci), z: toWorld(cj) };

    for (let radius = 1; radius <= maxRadius; radius++) {
      for (let dj = -radius; dj <= radius; dj++) {
        for (let di = -radius; di <= radius; di++) {
          // 只看当前环，避免重复检查内圈
          if (Math.max(Math.abs(di), Math.abs(dj)) !== radius) continue;
          const i = ci + di;
          const j = cj + dj;
          if (!isBlocked(i, j)) return { i, j, x: toWorld(i), z: toWorld(j) };
        }
      }
    }
    return null;
  };

  return {
    size,
    cellSize,
    origin,
    layerAGL,
    blockedCells,
    blockedRatio: blockedCells / (size * size),
    toCell,
    toWorld,
    flightY,
    isBlocked,
    isBlockedWorld: (x, z) => isBlocked(toCell(x), toCell(z)),
    nearestFree,
  };
}
