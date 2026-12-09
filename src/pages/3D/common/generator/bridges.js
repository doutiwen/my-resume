/**
 * 桥梁结构与驳岸
 *
 * 这一层只产出"结构件的落位与尺寸"，几何留给 render/BridgeMesh。
 * 零 three.js 依赖，可与其他生成模块一起搬进 Worker。
 *
 * 为什么必须单独一层
 *   RoadMeshBuilder 里的桥只是一块加深裙边的路面（P5 的权宜做法）：
 *   裙边悬在水面上方 6.5m 处截断，远看就是一块"浮板"。
 *   要让它读起来像桥，缺的不是贴图，而是三样结构物：
 *     ① 桥墩 —— 把桥面荷载传进河床，视觉上"落到地上"
 *     ② 桥台 —— 桥面与岸坡的交接处，挡住路堤的端头
 *     ③ 栏杆 —— 连续的水平线，是桥区别于路的最强线索
 *   再加一道驳岸（护岸墙）：水面与岸坡之间有一条明确的石砌边线，
 *   河道才不像一条被地形切出来的水沟。
 *
 * 桥墩间距
 *   按 28m 布墩（接近 30m 预制梁的常用跨径），只在"水面范围内"布，
 *   岸边浅滩不设墩。墩底埋进河床 1.5m、墩顶留 0.9m 梁高，
 *   这样墩子既不会悬空，也不会插进桥面。
 *
 * 双轨说明
 *   权宜：沿桥面折线按固定间距布置参数化构件
 *   真实做法：桥型（梁桥 / 拱桥 / 斜拉桥）与跨径来自桥梁设计图，
 *     墩位受通航孔、防洪与地质控制；栏杆是定型产品，
 *     驳岸是河道整治工程里的护岸结构（浆砌石 / 生态护坡）
 */

/** 栏杆的公共尺寸：生成层与渲染层共用，避免柱高与横杆高度对不上 */
export const BRIDGE_RAILING = {
  // 人行道相对车行道的抬高量（与道路、植被一致）
  lift: 0.15,
  // 栏杆距桥面边缘的距离
  inset: 0.45,
  // 栏杆柱高
  postHeight: 1.08,
  // 两道横杆相对人行道面的高度
  railHeights: [0.55, 1.02],
  // 横杆厚度
  railThickness: 0.09,
};

export const DEFAULT_BRIDGE_PARAMS = {
  // 桥面采样间距（米）。6m 对 5 点折线足够，再细只是浪费顶点
  sampleStep: 6,
  // 桥墩间距与截面
  pierSpacing: 28,
  pierAlongWidth: 1.8,
  pierAcrossDepth: 2.6,
  // 墩底埋入河床的深度
  pierEmbed: 1.5,
  // 墩顶到桥面底面的净距（梁高）
  pierTopGap: 0.9,
  // 太矮的"墩"没有结构意义，直接不生成
  pierMinHeight: 2.5,
  // 栏杆柱间距
  postSpacing: 2.6,
  // 桥面梁高：也是桥台顶到桥面的距离
  girderDepth: 0.95,
  // 桥台厚度（沿路方向）与埋深
  abutmentThickness: 2.6,
  abutmentEmbed: 1.0,
  // 驳岸：距河床半宽的外扩量、顶高与底深（相对常水位）
  revetmentOffset: 1.5,
  revetmentTop: 0.6,
  revetmentBottom: 2.0,
};

/** 把三维折线按固定间距重采样，返回带累计里程的站点 */
function resample(points, step) {
  if (!points || points.length < 2) return [];

  const out = [];
  let along = 0;

  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const dz = b[2] - a[2];
    const length = Math.hypot(dx, dz);
    const count = Math.max(1, Math.ceil(length / step));

    for (let k = 0; k < count; k++) {
      const t = k / count;
      out.push({
        x: a[0] + dx * t,
        y: a[1] + dy * t,
        z: a[2] + dz * t,
        along: along + length * t,
      });
    }

    along += length;
  }

  const last = points[points.length - 1];
  out.push({ x: last[0], y: last[1], z: last[2], along });

  // 补水平法线（切线绕 Y 转 90°），用于左右侧的构件落位
  for (let i = 0; i < out.length; i++) {
    const prev = out[Math.max(i - 1, 0)];
    const next = out[Math.min(i + 1, out.length - 1)];
    let tx = next.x - prev.x;
    let tz = next.z - prev.z;
    const len = Math.hypot(tx, tz) || 1;
    tx /= len;
    tz /= len;
    out[i].nx = -tz;
    out[i].nz = tx;
    // 绕 Y 的朝向：局部 +X 对齐切线
    out[i].rotation = Math.atan2(-tz, tx);
  }

  return out;
}

/** 按累计里程插值出一个站点 */
function sampleStation(stations, distance) {
  if (distance <= 0) return stations[0];
  const last = stations[stations.length - 1];
  if (distance >= last.along) return last;

  for (let i = 1; i < stations.length; i++) {
    if (distance > stations[i].along) continue;
    const a = stations[i - 1];
    const b = stations[i];
    const span = b.along - a.along || 1;
    const t = (distance - a.along) / span;
    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      z: a.z + (b.z - a.z) * t,
      nx: a.nx + (b.nx - a.nx) * t,
      nz: a.nz + (b.nz - a.nz) * t,
      rotation: a.rotation + (b.rotation - a.rotation) * t,
      along: distance,
    };
  }

  return last;
}

/**
 * 驳岸：沿河道中心线两侧各放一条护岸带
 * 顶高取常水位 + 0.6m、底深取常水位 − 2m，形成一道矮石墙，
 * 既压住水面与岸坡的过渡，也给河道一条明确的边线。
 */
function buildRevetments({ rivers, cfg }) {
  const revetments = [];

  for (const river of rivers) {
    if (!river?.waterLevel) continue;
    const pts = river.centerline;
    if (!pts || pts.length < 2) continue;

    const offset = river.halfWidth + cfg.revetmentOffset;

    for (const side of [-1, 1]) {
      const points = [];
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const prev = pts[Math.max(i - 1, 0)];
        const next = pts[Math.min(i + 1, pts.length - 1)];
        let tx = next[0] - prev[0];
        let tz = next[1] - prev[1];
        const len = Math.hypot(tx, tz) || 1;
        tx /= len;
        tz /= len;

        const t = i / (pts.length - 1);
        const waterY = river.waterLevel.sampleLevel(t);

        points.push({
          x: p[0] - tz * offset * side,
          z: p[1] + tx * offset * side,
          top: waterY + cfg.revetmentTop,
          bottom: waterY - cfg.revetmentBottom,
        });
      }

      revetments.push({ riverId: river.id, side, points });
    }
  }

  return revetments;
}

/**
 * @param {object} options
 * @param {Array} options.roads 三维道路（bridge=true 的才处理）
 * @param {object} options.terrain 已开挖地形（取河床与岸坡高程）
 * @param {Array} [options.rivers] 河道（驳岸沿中心线生成）
 * @param {object} [options.riverField] 河道距离场（判断桥面是否在水面上）
 * @param {object} [options.params]
 * @returns {{ decks: Array, piers: Array, posts: Array, abutments: Array, revetments: Array, stats: object }}
 */
export function buildBridges({ roads, terrain, rivers = [], riverField = null, params = {} }) {
  const cfg = { ...DEFAULT_BRIDGE_PARAMS, ...params };

  const decks = [];
  const piers = [];
  const posts = [];
  const abutments = [];

  const river = rivers[0] || null;
  const waterHalfWidth = river ? river.halfWidth : 0;
  const canDetectWater = Boolean(riverField && river);

  for (const road of roads) {
    if (!road.bridge) continue;

    const stations = resample(road.centerline, cfg.sampleStep);
    if (stations.length < 2) continue;

    const length = stations[stations.length - 1].along;
    const halfWidth = road.width / 2;

    decks.push({
      id: `deck-${road.id}`,
      roadId: road.id,
      width: road.width,
      deck: stations.map((s) => [s.x, s.y, s.z]),
    });

    // ---- 水面范围：桥墩只布在水里，桥台布在两岸 ----
    let firstWater = -1;
    let lastWater = -1;
    if (canDetectWater) {
      for (let i = 0; i < stations.length; i++) {
        const s = stations[i];
        if (riverField.sampleDistance(s.x, s.z) < waterHalfWidth) {
          if (firstWater < 0) firstWater = i;
          lastWater = i;
        }
      }
    }

    // ---- 桥墩 ----
    if (firstWater >= 0 && lastWater > firstWater) {
      const startAlong = stations[firstWater].along + cfg.pierSpacing * 0.5;
      const endAlong = stations[lastWater].along - cfg.pierSpacing * 0.5;

      for (let d = startAlong; d <= endAlong; d += cfg.pierSpacing) {
        const station = sampleStation(stations, d);
        const groundY = terrain.sampleHeight(station.x, station.z);
        const baseY = groundY - cfg.pierEmbed;
        const topY = station.y - cfg.girderDepth;
        const height = topY - baseY;
        if (height < cfg.pierMinHeight) continue;

        piers.push({
          roadId: road.id,
          x: station.x,
          y: baseY,
          z: station.z,
          width: cfg.pierAlongWidth,
          height,
          depth: cfg.pierAcrossDepth,
          rotation: station.rotation,
        });
      }

      // ---- 桥台：水面范围外侧一格，坐在岸坡上 ----
      for (const index of [Math.max(0, firstWater - 1), Math.min(stations.length - 1, lastWater + 1)]) {
        const station = stations[index];
        const groundY = terrain.sampleHeight(station.x, station.z);
        const baseY = groundY - cfg.abutmentEmbed;
        const topY = station.y - 0.2;
        const height = topY - baseY;
        if (height < 1) continue;

        abutments.push({
          roadId: road.id,
          x: station.x,
          y: baseY,
          z: station.z,
          // 沿路方向为厚度，横向为桥面全宽
          width: cfg.abutmentThickness,
          height,
          depth: road.width * 0.94,
          rotation: station.rotation,
        });
      }
    }

    // ---- 栏杆柱：全桥两侧连续布置 ----
    for (let d = 1; d <= length - 1; d += cfg.postSpacing) {
      const station = sampleStation(stations, d);
      for (const side of [-1, 1]) {
        const offset = side * (halfWidth - BRIDGE_RAILING.inset);
        posts.push({
          roadId: road.id,
          x: station.x + station.nx * offset,
          y: station.y + BRIDGE_RAILING.lift,
          z: station.z + station.nz * offset,
          height: BRIDGE_RAILING.postHeight,
          rotation: station.rotation,
        });
      }
    }
  }

  const revetments = buildRevetments({ rivers, cfg });

  return {
    decks,
    piers,
    posts,
    abutments,
    revetments,
    stats: {
      structureBridgeCount: decks.length,
      pierCount: piers.length,
      railingPostCount: posts.length,
      abutmentCount: abutments.length,
      revetmentSegmentCount: revetments.reduce(
        (sum, item) => sum + Math.max(0, item.points.length - 1),
        0
      ),
    },
  };
}

export const BRIDGE_REAL_WORLD_NOTE =
  '桥型、跨径与墩位来自桥梁设计图（受通航、防洪、地质控制），栏杆是定型产品，驳岸来自河道整治的护岸结构；本页按固定跨径 + 水面范围自动布墩，护岸沿水边放样';
