/**
 * 地形高度场
 *
 * 双轨说明：
 *   本模块只负责「把一组高度值包装成可采样的地形对象」，不关心高度从哪来。
 *   - 权宜实现：由 terrainProcedural 用 FBM 噪声生成（见下方 createTerrain）
 *   - 真实实现：由地形 Provider 读取 DEM(DTM) 栅格后，同样调用 createTerrainField 包装
 *   这样高程采样口径全局唯一（架构铁律）。
 *
 * 零 three.js 依赖，可整体搬进 Worker。
 */

import { fbm2D, ridged2D, smoothstep, clamp } from './noise.js';

/** 程序化地形的默认参数 */
export const DEFAULT_TERRAIN_PARAMS = {
  // 世界范围：halfSize 1000 => 2km × 2km
  halfSize: 1000,
  // 每边顶点数，512 时顶点间距约 3.9m
  resolution: 512,
  // 东西向整体坡降：西侧高、东侧低，保证河流自西向东流
  slopeHeight: 90,
  // 南北两侧山体高度
  wallHeight: 150,
  // 山体从 |z| / halfSize 的哪个比例开始抬升
  // 取值要大于「河道最大偏移 + 水面半宽」，否则河会爬到山脚上
  wallStart: 0.34,
  // 常规噪声起伏
  noiseAmplitude: 26,
  noiseFrequency: 0.0016,
  noiseOctaves: 5,
  // 山脊噪声，让山体有主次层次
  ridgeAmplitude: 55,
  ridgeFrequency: 0.0022,
};

/**
 * 把高度数组包装成可采样的地形对象
 * @param {object} options
 * @param {Float32Array} options.heights 长度必须为 resolution * resolution
 * @param {object} options.params 地形参数（含 halfSize / resolution）
 * @param {number} [options.seed]
 */
export function createTerrainField({ heights, params, seed = 1 }) {
  const halfSize = params.halfSize;
  const resolution = params.resolution;
  const size = halfSize * 2;
  const spacing = size / (resolution - 1);
  const maxIndex = resolution - 1;

  let minHeight = Infinity;
  let maxHeight = -Infinity;
  for (let i = 0; i < heights.length; i++) {
    const h = heights[i];
    if (h < minHeight) minHeight = h;
    if (h > maxHeight) maxHeight = h;
  }

  /**
   * 双线性采样高度
   * 越界时夹取到边界，保证采样函数在任何输入下都有定义
   */
  function sampleHeight(x, z) {
    const gx = clamp((x + halfSize) / spacing, 0, maxIndex);
    const gz = clamp((z + halfSize) / spacing, 0, maxIndex);

    const i0 = Math.floor(gx);
    const j0 = Math.floor(gz);
    const i1 = Math.min(i0 + 1, maxIndex);
    const j1 = Math.min(j0 + 1, maxIndex);

    const tx = gx - i0;
    const tz = gz - j0;

    const h00 = heights[j0 * resolution + i0];
    const h10 = heights[j0 * resolution + i1];
    const h01 = heights[j1 * resolution + i0];
    const h11 = heights[j1 * resolution + i1];

    const top = h00 + (h10 - h00) * tx;
    const bottom = h01 + (h11 - h01) * tx;
    return top + (bottom - top) * tz;
  }

  /**
   * 采样坡度，返回 tan 值（水平 1 单位对应的高差）
   * 必须由高度场差分算出，不能另算一套，否则地形与选址会对不上
   */
  function sampleSlope(x, z) {
    const d = spacing;
    const dhx = sampleHeight(x + d, z) - sampleHeight(x - d, z);
    const dhz = sampleHeight(x, z + d) - sampleHeight(x, z - d);
    return Math.hypot(dhx, dhz) / (2 * d);
  }

  /** 采样坡度角（度），便于可用区判定时按人类可读阈值配置 */
  function sampleSlopeDegrees(x, z) {
    return (Math.atan(sampleSlope(x, z)) * 180) / Math.PI;
  }

  /** 判断坐标是否在世界范围内 */
  function contains(x, z) {
    return Math.abs(x) <= halfSize && Math.abs(z) <= halfSize;
  }

  return {
    params,
    seed,
    halfSize,
    size,
    resolution,
    spacing,
    heights,
    minHeight,
    maxHeight,
    indexAt: (i, j) => j * resolution + i,
    sampleHeight,
    sampleSlope,
    sampleSlopeDegrees,
    contains,
  };
}

/**
 * 生成程序化地形（权宜之计）
 *
 * 形态：一条东西向的河谷
 *   - 东西向整体坡降：西高东低，保证河流能顺地势往下流
 *   - 南北两侧抬升成山，中间留出可建设的谷地
 *   - 噪声与山脊叠加，避免地形过于光滑
 *
 * 真实项目做法：读取 DEM(DTM) 栅格，本函数整体替换为栅格解析，
 * 下游 createTerrainField 与所有采样逻辑保持不变。
 */
export function createTerrain(options = {}) {
  const params = { ...DEFAULT_TERRAIN_PARAMS, ...options };
  const seed = params.seed ?? 1;
  const { halfSize, resolution } = params;
  const size = halfSize * 2;
  const spacing = size / (resolution - 1);

  const heights = new Float32Array(resolution * resolution);

  for (let j = 0; j < resolution; j++) {
    const z = -halfSize + j * spacing;
    // 南北山体的抬升系数：谷底为 0，边界处为 1
    const wallT = smoothstep(params.wallStart, 1, Math.abs(z) / halfSize);

    for (let i = 0; i < resolution; i++) {
      const x = -halfSize + i * spacing;

      // 东西向坡降：x 越小（西侧）越高
      const tilt = params.slopeHeight * (1 - (x + halfSize) / size);

      // 南北山体
      const wall = params.wallHeight * wallT;

      // 噪声：越靠山体起伏越大，谷底相对平缓
      const noiseScale = 0.35 + wallT * 1.4;
      const n = fbm2D(x * params.noiseFrequency, z * params.noiseFrequency, seed, {
        octaves: params.noiseOctaves,
      });

      // 山脊只在山体区域叠加，谷底保持平整便于后续布置城市
      const ridge =
        ridged2D(x * params.ridgeFrequency, z * params.ridgeFrequency, seed + 104729, {
          octaves: 4,
        }) *
        params.ridgeAmplitude *
        wallT;

      heights[j * resolution + i] =
        tilt + wall + (n - 0.5) * 2 * params.noiseAmplitude * noiseScale + ridge;
    }
  }

  return createTerrainField({ heights, params, seed });
}

/**
 * 用新的高度数组派生一份新地形，其余参数与采样逻辑复用
 * 地形修改器（如挖河谷）通过它产出修改后的地形
 */
export function withHeights(field, heights) {
  return createTerrainField({
    heights,
    params: field.params,
    seed: field.seed,
  });
}
