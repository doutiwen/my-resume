/**
 * 分级路网生成
 *
 * 双轨说明
 *   权宜：按「主干 → 次干 → 支路」的层级网格 + 节点抖动生成
 *   真实做法：读取 OSM `highway=*` / 天地图路网 / 导航电子地图，
 *     或规划部门的路网规划（含红线宽度与等级）
 *
 * 为什么不是"均匀网格"
 *   真实城市路网是分级铺开的：先有主动脉（宽、直、间距大），
 *   再有次干路把大块切成中块，最后支路填充街区。
 *   均匀网格生成出来的城市像电子表格，没有层次。
 *
 * 本模块的层级判定
 *   所有坐标都是支路间距的整数倍，于是用下标就能判断等级：
 *     下标是 arterialEvery 的倍数 → 主干路
 *     否则是 collectorEvery 的倍数 → 次干路
 *     其余 → 支路
 *   一条边的等级取决于它所在的那条线的等级。
 *
 * 拓扑
 *   节点 = 网格交点（带抖动），边 = 相邻节点之间的连线。
 *   抖动是按节点独立加的，所以共享同一节点的两条边不会错位。
 *
 * 零 three.js 依赖，可整体搬进 Worker。
 */

import { createPrng } from './prng.js';
import { ROAD_TEMPLATES } from './roadTemplates.js';

export const DEFAULT_ROAD_PARAMS = {
  // 支路间距（米），同时是所有坐标的最小刻度
  localSpacing: 100,
  // 每隔几条支路出现一条次干路（300m）
  collectorEvery: 3,
  // 每隔几条支路出现一条主干路（600m）
  arterialEvery: 6,
  // 节点抖动幅度（相对 localSpacing 的比例）。
  // 完全不抖动会非常像电子表格，轻微抖动立刻有"城市"的味道，且成本极低
  jitterRatio: 0.14,
  // 路网覆盖半径占世界半径的比例
  maxRadiusRatio: 0.9,
};

/**
 * @param {object} options
 * @param {number} options.halfSize 世界半径
 * @param {number} options.seed 路网种子
 * @param {object} [options.params] 参数覆盖
 * @param {object} options.suitability 可用区判定器
 * @returns {{nodes:Array, edges:Array, config:object}}
 */
export function createRoadNetwork({ halfSize, seed = 1, params = {}, suitability }) {
  const cfg = { ...DEFAULT_ROAD_PARAMS, ...params };

  // 防御：层级步长必须是正整数，否则取模判级会得到无意义的结果
  const arterialEvery = Math.max(1, Math.round(cfg.arterialEvery));
  const collectorEvery = Math.max(1, Math.round(cfg.collectorEvery));

  const prng = createPrng(seed >>> 0);
  const step = cfg.localSpacing;
  const span = halfSize * cfg.maxRadiusRatio;
  const maxIndex = Math.floor(span / step);

  // 节点按 (i, j) 二维下标组织，i 对应 x，j 对应 z
  const size = maxIndex * 2 + 1;
  const gridIndex = (i, j) => (j + maxIndex) * size + (i + maxIndex);

  /** 由坐标下标判断该线属于哪个等级 */
  function levelOfIndex(k) {
    if (k % arterialEvery === 0) return 'arterial';
    if (k % collectorEvery === 0) return 'collector';
    return 'local';
  }

  const nodes = [];
  const jitter = step * cfg.jitterRatio;

  for (let j = -maxIndex; j <= maxIndex; j++) {
    for (let i = -maxIndex; i <= maxIndex; i++) {
      const baseX = i * step;
      const baseZ = j * step;

      // 每个节点固定取两次随机数，循环顺序固定 → 同种子结果完全可复现
      const x = baseX + prng.range(-jitter, jitter);
      const z = baseZ + prng.range(-jitter, jitter);

      const valid = suitability.isRoadNode(x, z);

      nodes.push({
        id: `n-${i}-${j}`,
        i,
        j,
        x,
        z,
        // y 由 elevation 模块统一赋值，这里只占位
        y: 0,
        valid,
      });
    }
  }

  const edges = [];
  let edgeSeq = 0;
  // 沿线水面采样数：太少会漏判跨河，太多没必要
  const waterSamples = 6;

  /**
   * 尝试生成一条边
   * @param {string} level 该边所属道路等级
   */
  function considerEdge(i1, j1, i2, j2, level) {
    const a = nodes[gridIndex(i1, j1)];
    const b = nodes[gridIndex(i2, j2)];
    if (!a?.valid || !b?.valid) return;

    // 沿线采样，判断是否穿过水面
    let waterHits = 0;
    for (let s = 0; s <= waterSamples; s++) {
      const t = s / waterSamples;
      const x = a.x + (b.x - a.x) * t;
      const z = a.z + (b.z - a.z) * t;
      if (suitability.isWater(x, z)) waterHits++;
    }

    // 只要碰到水面就丢弃。
    // 早期版本允许"碰到一点水"的边留下来并标成桥，结果出现大量半截压在河道上的
    // 路面（视觉上像悬浮在地形上的深色板）。跨河统一交给后面专门的桥段生成，
    // 常规边一律不上水，路面与水面就不可能有重叠。
    if (waterHits > 0) return;

    const template = ROAD_TEMPLATES[level] || ROAD_TEMPLATES.local;

    edges.push({
      id: `e-${edgeSeq++}`,
      from: a.id,
      to: b.id,
      // 保存下标而不是对象引用，便于序列化（后续搬 Worker 时可直接结构化克隆）
      fromIndex: gridIndex(i1, j1),
      toIndex: gridIndex(i2, j2),
      level,
      templateId: template.id,
      width: template.width,
      // 常规边不跨水，桥段由后面的专门步骤生成
      bridge: false,
    });
  }

  // 横向边：沿 j 这条水平线，连接 (i,j) 与 (i+1,j)
  for (let j = -maxIndex; j <= maxIndex; j++) {
    const level = levelOfIndex(j);
    for (let i = -maxIndex; i < maxIndex; i++) {
      considerEdge(i, j, i + 1, j, level);
    }
  }

  // 纵向边：沿 i 这条竖直线，连接 (i,j) 与 (i,j+1)
  for (let i = -maxIndex; i <= maxIndex; i++) {
    const level = levelOfIndex(i);
    for (let j = -maxIndex; j < maxIndex; j++) {
      considerEdge(i, j, i, j + 1, level);
    }
  }

  // 3. 跨河桥
  //    河道把可建设区分成南北两半。由于河道宽约 240m、节点间距 100m，
  //    河两侧的相邻有效节点至少隔了 2~3 个格子，常规的四邻接边跨不过去，
  //    结果就是南北两片路网互不相连。
  //    这里沿每条纵线（南北向）找出被河道隔开的相邻有效节点，补一条桥。
  //    只补南北向：河道是东西走向，东西向的"桥"会变成沿河而建的长桥，不合理。
  for (let i = -maxIndex; i <= maxIndex; i++) {
    const column = [];
    for (let j = -maxIndex; j <= maxIndex; j++) {
      const node = nodes[gridIndex(i, j)];
      if (node.valid) column.push(node);
    }
    if (column.length < 2) continue;

    // j 随 z 单调递增，按 j 排序即可得到由南到北的顺序
    column.sort((a, b) => a.j - b.j);

    for (let k = 0; k < column.length - 1; k++) {
      const south = column[k];
      const north = column[k + 1];
      const gap = Math.abs(north.z - south.z);

      // 相邻格子说明中间没有河道，不需要桥
      if (gap <= step * 1.5) continue;

      const midX = (south.x + north.x) / 2;
      const midZ = (south.z + north.z) / 2;
      // 中间必须有水，否则这是山坡造成的断档，不该架桥
      if (!suitability.isWater(midX, midZ)) continue;

      const level = levelOfIndex(i);
      const template = ROAD_TEMPLATES[level] || ROAD_TEMPLATES.local;

      edges.push({
        id: `b-${edgeSeq++}`,
        from: south.id,
        to: north.id,
        fromIndex: gridIndex(south.i, south.j),
        toIndex: gridIndex(north.i, north.j),
        level,
        templateId: template.id,
        width: template.width,
        bridge: true,
      });
    }
  }

  return {
    nodes,
    edges,
    config: cfg,
    // 供 blocks 模块按网格下标反查节点：gridIndex(i, j) = (j + maxIndex) * size + (i + maxIndex)
    maxIndex,
    size,
  };
}
