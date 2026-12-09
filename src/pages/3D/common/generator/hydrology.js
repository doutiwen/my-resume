/**
 * 水文：河道中心线、距离场、沿程水位曲线
 *
 * 双轨说明：
 *   - 权宜实现：中心线由「低频正弦 + 噪声」生成，水位由地形采样后单调化推导
 *   - 真实做法：中心线来自水系矢量（天地图 / OSM / 水利"一张图"），
 *     水位来自水文站的常水位 / 设计洪水位，不由地形推导
 *   两者最终都输出同一份结构：{ centerline, width, waterLevel }，
 *   下游「水深计算 → 水面几何 → 水体着色」完全复用。
 *
 * 零 three.js 依赖，可整体搬进 Worker。
 */

import { createPrng } from './prng.js';
import { valueNoise2D, smoothstep, clamp } from './noise.js';

/** 河道默认参数 */
export const DEFAULT_RIVER_PARAMS = {
  // 水面名义宽度（米）。2km 场地下太窄会被地形吞掉，170m 在远景中才读得出来
  width: 170,
  // 河岸从河床抬升到岸顶所需的水平距离
  bankWidth: 34,
  // 河谷影响范围，超出这个距离地形不再被整平
  valleyWidth: 360,
  // 河床相对水面的下切深度
  depth: 14,
  // 水面相对岸顶的落差，保证河岸露出
  clearance: 3,
  // 蜿蜒幅度
  meanderAmplitude: 150,
  // 蜿蜒频率
  meanderFrequency: 1.4,
  // 中心线采样间距。太稀会在弯道处让水面带出现折角和自交硬边
  sampleSpacing: 14,
  // 河谷蜿蜒允许的最大 |z|，避免河爬到山体上
  maxOffsetRatio: 0.2,
  // 水位曲线采样段数
  levelSamples: 240,
};

/**
 * 生成一条自西向东穿过场地的河道中心线
 * @returns {object} river 数据（含 centerline / 各项参数）
 */
export function createRiver({ halfSize, seed = 1, params = {} }) {
  const cfg = { ...DEFAULT_RIVER_PARAMS, ...params };
  // 用派生种子，避免与地形噪声共用序列导致形态耦合
  const prng = createPrng((seed ^ 0x5bf03635) >>> 0);

  const startZ = prng.range(-0.12, 0.12) * halfSize;
  const endZ = prng.range(-0.12, 0.12) * halfSize;
  const phase = prng.next() * Math.PI * 2;
  const noiseSeed = prng.int(1, 99991);

  const total = halfSize * 2;
  const count = Math.max(2, Math.round(total / cfg.sampleSpacing) + 1);
  const maxOffset = halfSize * cfg.maxOffsetRatio;

  const centerline = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const x = -halfSize + t * total;

    // 基础蜿蜒
    const meander = Math.sin(t * Math.PI * 2 * cfg.meanderFrequency + phase) * cfg.meanderAmplitude;
    // 噪声扰动，打散规律的正弦曲线
    const wobble =
      (valueNoise2D(t * 6, phase, noiseSeed) - 0.5) * 2 * cfg.meanderAmplitude * 0.4;

    const z = clamp(
      startZ + (endZ - startZ) * t + meander + wobble,
      -maxOffset,
      maxOffset
    );

    centerline.push([x, z]);
  }

  return {
    id: 'river-main',
    centerline,
    halfWidth: cfg.width / 2,
    width: cfg.width,
    bankWidth: cfg.bankWidth,
    valleyWidth: cfg.valleyWidth,
    depth: cfg.depth,
    clearance: cfg.clearance,
    params: cfg,
    // 水位曲线在 buildWaterLevelProfile 之后填入
    waterLevel: null,
    // 真实方案里这里应当是从水系矢量带过来的属性（河名、等级、水面高程等）
    source: 'procedural',
  };
}

/**
 * 取中心线上 t ∈ [0,1] 处的坐标
 * t 以顶点序号归一化，不是严格弧长，便于与距离场的 along 值对齐
 */
export function pointAt(centerline, t) {
  const n = centerline.length;
  const g = clamp(t, 0, 1) * (n - 1);
  const i0 = Math.floor(g);
  const i1 = Math.min(i0 + 1, n - 1);
  const f = g - i0;
  const a = centerline[i0];
  const b = centerline[i1];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}

/**
 * 构建河道距离场
 *
 * 不逐顶点遍历整条曲线（那会是数千万次距离计算），
 * 而是以低分辨率栅格为容器，逐线段只写入其影响包围盒，
 * 再把栅格双线性插值给地形顶点使用。
 *
 * @returns {object} 含 sampleDistance / sampleAlong
 */
export function buildRiverField({ rivers, halfSize, resolution }) {
  const res = resolution;
  const size = halfSize * 2;
  const cell = size / (res - 1);

  // 存储平方距离，最后统一开方，避免反复 sqrt
  const dist2 = new Float32Array(res * res).fill(Infinity);
  const along = new Float32Array(res * res);

  for (const river of rivers) {
    const pts = river.centerline;
    const segCount = pts.length - 1;
    const radius = river.valleyWidth;

    for (let s = 0; s < segCount; s++) {
      const [x1, z1] = pts[s];
      const [x2, z2] = pts[s + 1];
      const vx = x2 - x1;
      const vz = z2 - z1;
      const len2 = vx * vx + vz * vz;

      // 只处理该线段影响范围内的格子
      const minX = Math.max(0, Math.floor((Math.min(x1, x2) - radius + halfSize) / cell));
      const maxX = Math.min(res - 1, Math.ceil((Math.max(x1, x2) + radius + halfSize) / cell));
      const minZ = Math.max(0, Math.floor((Math.min(z1, z2) - radius + halfSize) / cell));
      const maxZ = Math.min(res - 1, Math.ceil((Math.max(z1, z2) + radius + halfSize) / cell));

      for (let j = minZ; j <= maxZ; j++) {
        const pz = -halfSize + j * cell;
        const rowBase = j * res;

        for (let i = minX; i <= maxX; i++) {
          const px = -halfSize + i * cell;

          // 点到线段的最短距离
          let localT = len2 > 0 ? ((px - x1) * vx + (pz - z1) * vz) / len2 : 0;
          localT = localT < 0 ? 0 : localT > 1 ? 1 : localT;

          const cx = x1 + vx * localT;
          const cz = z1 + vz * localT;
          const dx = px - cx;
          const dz = pz - cz;
          const d2 = dx * dx + dz * dz;

          const idx = rowBase + i;
          if (d2 < dist2[idx]) {
            dist2[idx] = d2;
            along[idx] = (s + localT) / segCount;
          }
        }
      }
    }
  }

  // 开方得到真实距离
  const dist = new Float32Array(res * res);
  for (let i = 0; i < dist.length; i++) {
    dist[i] = dist2[i] === Infinity ? Infinity : Math.sqrt(dist2[i]);
  }

  return createRiverField({ resolution: res, cell, halfSize, dist, along });
}

/**
 * 把距离场栅格包装成可采样对象
 *
 * 与 createTerrainField 同一思路：数据（栅格）与采样逻辑分离。
 * Worker 里只传 Float32Array，主线程用同一份工厂重建采样函数，
 * 两边算出来的距离与沿程参数逐位一致，不依赖任何闭包或全局状态。
 *
 * @param {object} options
 * @param {number} options.resolution 栅格边长
 * @param {number} options.cell 栅格间距（米）
 * @param {number} options.halfSize 世界半径
 * @param {Float32Array} options.dist 到河道中心线的距离
 * @param {Float32Array} options.along 沿程参数 0~1
 */
export function createRiverField({ resolution, cell, halfSize, dist, along }) {
  const res = resolution;

  /** 双线性采样距离场 */
  function sampleDistance(x, z) {
    const gx = clamp((x + halfSize) / cell, 0, res - 1);
    const gz = clamp((z + halfSize) / cell, 0, res - 1);
    const i0 = Math.floor(gx);
    const j0 = Math.floor(gz);
    const i1 = Math.min(i0 + 1, res - 1);
    const j1 = Math.min(j0 + 1, res - 1);
    const tx = gx - i0;
    const tz = gz - j0;

    const d00 = dist[j0 * res + i0];
    const d10 = dist[j0 * res + i1];
    const d01 = dist[j1 * res + i0];
    const d11 = dist[j1 * res + i1];

    // 无穷值（线段包围盒外）按一个大距离处理，插值时不会污染近处
    const safe = (v) => (v === Infinity ? 1e6 : v);
    const top = safe(d00) + (safe(d10) - safe(d00)) * tx;
    const bottom = safe(d01) + (safe(d11) - safe(d01)) * tx;
    return top + (bottom - top) * tz;
  }

  /** 双线性采样沿程参数 t */
  function sampleAlong(x, z) {
    const gx = clamp((x + halfSize) / cell, 0, res - 1);
    const gz = clamp((z + halfSize) / cell, 0, res - 1);
    const i0 = Math.floor(gx);
    const j0 = Math.floor(gz);
    const i1 = Math.min(i0 + 1, res - 1);
    const j1 = Math.min(j0 + 1, res - 1);
    const tx = gx - i0;
    const tz = gz - j0;

    const a00 = along[j0 * res + i0];
    const a10 = along[j0 * res + i1];
    const a01 = along[j1 * res + i0];
    const a11 = along[j1 * res + i1];

    const top = a00 + (a10 - a00) * tx;
    const bottom = a01 + (a11 - a01) * tx;
    return top + (bottom - top) * tz;
  }

  return { resolution: res, cell, halfSize, dist, along, sampleDistance, sampleAlong };
}

/** 一维滑动平均 */
function movingAverage(values, radius) {
  const out = new Array(values.length);
  for (let i = 0; i < values.length; i++) {
    let sum = 0;
    let count = 0;
    for (let k = i - radius; k <= i + radius; k++) {
      if (k < 0 || k >= values.length) continue;
      sum += values[k];
      count++;
    }
    out[i] = sum / count;
  }
  return out;
}

/**
 * 由地形采样推导沿程水位曲线（权宜之计）
 *
 * 真实项目做法：水位由水文数据给定（常水位 / 设计洪水位），
 * 本函数整体替换为读取水位表，下游逻辑不变。
 *
 * 为什么必须单调不升：
 *   水位一旦在下游高于上游，河道里就会出现"水往高处流"的观感，
 *   而且开挖时会把上游段越挖越深，形成一条不合理的深沟。
 *
 * 输出是一个按沿程参数 t ∈ [0,1] 索引的一维水位表，
 * 下游的水面几何与河床开挖都只通过 sampleLevel(t) 取用，
 * 所以换成真实水位数据时只需要喂一张同样结构的表。
 */
export function buildWaterLevelProfile({ river, terrain }) {
  const samples = river.params.levelSamples;
  const centerline = river.centerline;

  // 1. 沿中心线采样原始地形高度。
  //    注意必须用"开挖前"的地形，否则挖完再取水位会得到自洽但错误的深度。
  const raw = new Array(samples + 1);
  for (let i = 0; i <= samples; i++) {
    const [x, z] = pointAt(centerline, i / samples);
    raw[i] = terrain.sampleHeight(x, z);
  }

  // 2. 平滑：地形有细碎起伏，直接拿来当水位会让水面跟着抖动，
  //    看起来像一条被拉皱的塑料带。滑动平均抹掉高频扰动。
  const smoothed = movingAverage(raw, 8);

  // 3. 单调化 + 下压：
  //    用一个"从上游到下游的累积最小值"保证水位只降不升（遇到地形回升就保持不变，
  //    相当于水被挡住、原地形成回水），再整体下压 clearance，
  //    让河岸露出水面、岸边不至于被淹。
  const levels = new Array(samples + 1);
  let prev = Infinity;
  for (let i = 0; i <= samples; i++) {
    prev = Math.min(prev, smoothed[i]);
    levels[i] = prev - river.clearance;
  }

  return createWaterLevelProfile({ samples, levels });
}

/**
 * 把一张水位表包装成可采样对象
 * Worker 只传 levels 数组，主线程用同一份工厂重建 sampleLevel，
 * 保证水面几何、河床开挖与地形湿带在两条执行路径上取到完全相同的水位。
 */
export function createWaterLevelProfile({ samples, levels, source = 'derived' }) {
  /**
   * 按沿程参数 t 线性插值取水位
   * 水面几何、河床开挖、地形湿带三处都调用它，保证用的是同一份水位
   */
  function sampleLevel(t) {
    const g = clamp(t, 0, 1) * samples;
    const i0 = Math.floor(g);
    const i1 = Math.min(i0 + 1, samples);
    const f = g - i0;
    return levels[i0] + (levels[i1] - levels[i0]) * f;
  }

  return { samples, levels, sampleLevel, source };
}

/**
 * 河床剖面：给定「到河心的距离」，返回该处应当被挖到的高度
 *
 * 为什么要分三段，而不是一条简单的抛物线：
 *   · 纯抛物线会挖出"滑梯"一样的对称沟，一眼看出是公式生成的
 *   · 简单的矩形槽会挖出"水渠"，边缘过于生硬
 *   真实河谷的形态是：中间平缓河床 + 边缘缓坡浅滩 + 明确的河岸 + 过渡到原地形。
 *
 * 三段结构（按到河心距离 d 递增）：
 *   ① 河床段  d ≤ 河床半宽
 *        中间最深，越靠边越浅，形成缓坡浅滩。
 *        浅滩不是为了好看：它是"水深 → 颜色"渐变的物理来源，
 *        没有浅滩，深浅过渡就会在水面中间突兀地跳变。
 *   ② 河岸段  河床半宽 < d ≤ 河床半宽 + 河岸宽
 *        从浅滩顶线性抬升到岸顶，形成清晰可读的岸线。
 *   ③ 河谷段  更远处 → valleyWidth
 *        用 smoothstep 从岸顶平滑过渡回原始地形，
 *        保证和没被挖过的地形之间没有折痕。
 *
 * 关键约束：返回值取 min(目标高度, 原始高度) —— 只下切、不上抬。
 *   否则遇到低洼处会把它填平，等于在河里凭空垒出一道坝。
 *
 * @param {number} distance       该点到河道中心线的水平距离（米）
 * @param {number} originalHeight 开挖前的原始地形高度
 * @param {number} waterY         该处的水面高程（来自水位曲线）
 * @param {object} river          河道参数对象
 * @returns {number} 开挖后该点的高度
 */
export function riverBedProfile(distance, originalHeight, waterY, river) {
  // 河床半宽：水面宽度的一半
  const bedHalf = river.halfWidth;
  // 河岸段结束的位置
  const bankEdge = bedHalf + river.bankWidth;
  // 岸顶高程：水面之上抬一点，保证岸线露出水面
  const bankTopY = waterY + river.clearance;
  // 河心最低点高程
  const bedY = waterY - river.depth;
  // 浅滩抬升量：取深度的 0.8，意味着岸边水深约为总深度的 20%，
  // 这样岸边会呈现明显的浅水色，与河心的暗色形成层次
  const shelf = river.depth * 0.8;

  let target;

  if (distance <= bedHalf) {
    // ① 河床段：中段平坦，靠岸抬升成浅滩。
    //    用 smoothstep 而不是线性，避免在河心到浅滩的转折处出现折痕
    const u = smoothstep(bedHalf * 0.45, bedHalf, distance);
    target = bedY + shelf * u;
  } else if (distance <= bankEdge) {
    // ② 河岸段：从浅滩顶线性抬升到岸顶。
    //    这里刻意用线性而不是 smoothstep：河岸要有明确的坡面，
    //    smoothstep 两端导数趋零会让岸线变得很"软"，读不出边界
    const u = (distance - bedHalf) / river.bankWidth;
    target = bedY + shelf + (bankTopY - bedY - shelf) * u;
  } else {
    // ③ 河谷段：从岸顶平滑回到原始地形。
    //    用 smoothstep 保证与原始地形衔接处没有硬折痕
    const u = smoothstep(bankEdge, river.valleyWidth, distance);
    target = bankTopY + (originalHeight - bankTopY) * u;
  }

  // 只下切不上抬，避免把低洼处填平
  return Math.min(target, originalHeight);
}
