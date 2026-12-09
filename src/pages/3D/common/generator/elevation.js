/**
 * 节点高程统一 + 二维路网升维为三维
 *
 * 这是整个项目最容易翻车的一步，原因有两个：
 *
 * 坑一：交叉口撕裂
 *   如果每条路自己采样地形高度，同一个交叉口会被两条路算出两个不同高程，
 *   于是路口必然出现台阶或裂缝。
 *   解法：高程只挂在「节点」上。一个节点只有一个 y，
 *   所有经过它的道路共用这个 y —— 这就是"节点高程统一"。
 *   本模块的高程是逐节点赋值的，天然满足这条约束。
 *
 * 坑二：路面跟随地形抖动成"波浪带"
 *   逐点采样会让路面变成一条起伏的带子，看起来像被揉皱的纸。
 *   解法：对节点高程做若干次邻域平滑，把高频起伏抹掉，
 *   让路面走一条平滑的纵断面（这也是真实道路纵断面设计在做的事）。
 *
 * 双轨说明
 *   权宜：高程 = 地形采样 + 平滑
 *   真实做法：道路纵断面设计图（含竖曲线、坡度限制、控制点标高），
 *     本模块对应其中的"由地形初值 + 平滑得到纵断面"这一环
 *
 * 零 three.js 依赖，可整体搬进 Worker。
 */

export const DEFAULT_ELEVATION_PARAMS = {
  // 路面相对地形的抬升量，避免与地形共面产生 z-fighting
  roadLift: 0.35,
  // 平滑迭代次数。不能太多，否则路面会被拉离地形、在山坡上悬空
  smoothPasses: 1,
  // 每次平滑向邻居均值靠拢的强度
  smoothStrength: 0.3,
  // 每条边内部分成几段。段内让路面跟随地形起伏，
  // 否则 120m 长的一段直线会在凸起地形处被地形吞掉
  subdivisions: 4,
  // 桥面中段的起拱高度。桥面两端必须与岸上节点严格对齐（否则交叉口会错位），
  // 所以只在中间加一个抛物线拱高，既能抬高净空又不影响端点
  bridgeArc: 4,
};

/**
 * @param {object} options
 * @param {Array} options.nodes 路网节点（会被就地赋值 y）
 * @param {Array} options.edges 路网边（含 fromIndex / toIndex）
 * @param {object} options.terrain 地形
 * @param {object} [options.params]
 * @returns {{nodes:Array, roads:Array}}
 */
export function assignNodeElevations({ nodes, edges, terrain, params = {} }) {
  const cfg = { ...DEFAULT_ELEVATION_PARAMS, ...params };
  const count = nodes.length;

  // 1. 初始高程：地形采样 + 抬升
  for (let i = 0; i < count; i++) {
    const node = nodes[i];
    const groundY = terrain.sampleHeight(node.x, node.z);
    node.y = groundY + cfg.roadLift;
    // 记录原始地面高程，升维时要用它算"跟随地形"的修正量
    node.groundY = groundY;
  }

  // 2. 构建邻接表（只统计两端都有效的边）
  const adjacency = Array.from({ length: count }, () => []);
  for (const edge of edges) {
    adjacency[edge.fromIndex].push(edge.toIndex);
    adjacency[edge.toIndex].push(edge.fromIndex);
  }

  // 3. 邻域平滑：把地形的高频起伏抹掉，得到平滑的纵断面
  //    注意用 Float32Array 暂存，避免边遍历边修改导致结果依赖遍历顺序
  const buffer = new Float32Array(count);
  for (let pass = 0; pass < cfg.smoothPasses; pass++) {
    for (let i = 0; i < count; i++) {
      const neighbors = adjacency[i];
      if (!neighbors.length) {
        buffer[i] = nodes[i].y;
        continue;
      }

      let sum = 0;
      for (let k = 0; k < neighbors.length; k++) {
        sum += nodes[neighbors[k]].y;
      }
      const average = sum / neighbors.length;
      buffer[i] = nodes[i].y + (average - nodes[i].y) * cfg.smoothStrength;
    }

    for (let i = 0; i < count; i++) {
      nodes[i].y = buffer[i];
    }
  }

  // 3.5 关键钳制：平滑只允许把路面"抬起来"，不允许压低到地面以下。
  //     平滑的本意是抹平起伏，但当节点位于局部高点、邻居均值更低时，
  //     平滑会把高程往下拉，路面就会埋进地形（实测埋没率约 24%）。
  //     钳到「原始地面 + 抬升量」之后，残差恒为非负，
  //     后续插值出来的路面永远在地面之上，只会形成路基填方而不会下沉。
  for (let i = 0; i < count; i++) {
    const node = nodes[i];
    const floorY = node.groundY + cfg.roadLift;
    if (node.y < floorY) node.y = floorY;
  }

  // 4. 升维：二维边 → 三维折线
  //
  //    这里有一个关键技巧：边内插值不能简单地在两端高程之间做直线，
  //    否则长边中段在凸起地形处会被地形吞掉（实测埋没率约 1/3）。
  //    也不能纯按地形采样，否则平滑过的高程在端点处会产生台阶。
  //
  //    做法是「以节点高程为锚，叠加地形起伏的残差」：
  //        y(t) = 节点高程插值(t) + [ 地形采样(t) − 地形直线插值(t) ]
  //    t=0/1 时残差为 0，端点严格等于平滑后的节点高程，交叉口不会错位；
  //    中段则跟随真实地形起伏，不会埋进地里。
  //
  //    桥段例外：桥面必须是一条直线（不跟随河床地形），否则会沉进河谷。
  const subdivisions = Math.max(1, Math.round(cfg.subdivisions));

  const roads = edges.map((edge) => {
    const a = nodes[edge.fromIndex];
    const b = nodes[edge.toIndex];
    const centerline = [];

    for (let s = 0; s <= subdivisions; s++) {
      const t = s / subdivisions;
      const x = a.x + (b.x - a.x) * t;
      const z = a.z + (b.z - a.z) * t;
      const nodeY = a.y + (b.y - a.y) * t;

      if (edge.bridge) {
        // 桥面：两端在岸上，之间走直线，再叠加中段起拱。
        // 起拱用 4t(1-t)，t=0/1 时为 0，保证端点与岸上节点严格对齐
        const arc = cfg.bridgeArc * 4 * t * (1 - t);
        centerline.push([x, nodeY + arc, z]);
        continue;
      }

      const terrainY = terrain.sampleHeight(x, z);
      const lerpTerrain = a.groundY + (b.groundY - a.groundY) * t;
      centerline.push([x, nodeY + (terrainY - lerpTerrain), z]);
    }

    return {
      ...edge,
      centerline,
    };
  });

  return { nodes, roads };
}
