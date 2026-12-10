/**
 * 道路渲染（P5 横断面放样 + P10 车道标线）
 *
 * 与 P3 版本的区别
 *   P3 只是"按等级画一条带宽的板"，用来看路网拓扑对不对。
 *   P5 开始按 roadTemplates 的横断面模板逐层放样：
 *     人行道 / 绿化带 / 车道 / 中央分隔带 各自出几何、各自抬高、各自上色。
 *   这样车行道与人行道之间就有 15cm 的路缘石立面，横断面层次才读得出来。
 *
 * 放样原理
 *   沿道路中心线逐站点计算切线与法线，把横断面的每一层
 *   按"相对中心线的横向偏移"展开成左右两条边，再在相邻站点之间连成四边形。
 *   因为是把二维横断面沿三维中心线扫掠，所以无论道路是直的还是弯的、
 *   是平的还是有坡的，都不会发生拉伸（和建筑立面用世界坐标算窗格是同一个思路）。
 *
 * 层次的高度
 *   车道层 dy = 0（基准面）
 *   其余层 dy = CURB_HEIGHT（0.15m），形成路缘石
 *   相邻层高度不同处补一道竖直立面，否则会看到缝隙
 *
 * 合批
 *   按"层类型"合并，而不是按道路等级合并：
 *   全城所有人行道共用一个几何体、所有车道共用另一个。
 *   这样才有"统一材质"的语义，也把 drawcall 压到 5 个左右。
 *
 * 车道标线（P10）
 *   标线不画在贴图上，而是由横断面坐标在着色器里算出来 —— 这是能同时
 *   满足"宽度无关"和"零贴图"的唯一做法：
 *     · 顶点带两个属性：aMarkUv = (横断面 0~1, 沿路里程 m)
 *                      aMarkStyle = (车道数, 车道层宽度 m, 是否双向)
 *     · 着色器把 0~1 还原成米制横向位置，再按车道数等分，
 *       到分界线的距离小于线宽就画线
 *   因为等分是用"车道层宽度 / 车道数"算的，所以主干路 13m 四车道和
 *   支路 7m 两车道用的是同一份着色器，谁都不用改参数。
 *   如果改成在世界坐标上铺一张标线贴图，就得为每种路宽准备一套 UV。
 *
 *   竖直的裙边 / 路缘立面上的顶点横断面坐标填 -1，
 *   着色器据此判定"这不是路面"，不画标线 —— 否则标线会顺着裙边淌下去。
 *
 * 交叉口
 *   补片由 generator/intersections 用凸包算出多边形，这里做扇形三角化。
 *   补片整体下沉 2cm，与路面重叠处被路面盖住，只在空隙处露出。
 *   交叉口内不画标线（现实中也只有导向线，本批次不做）。
 */

import {
  Group,
  Mesh,
  BufferGeometry,
  BufferAttribute,
  MeshStandardNodeMaterial,
  Color,
  DoubleSide,
} from 'three/webgpu';
import {
  attribute,
  positionWorld,
  vec2,
  vec3,
  float,
  abs,
  floor,
  fract,
  fwidth,
  max,
  mix,
  step,
  sin,
  dot,
  smoothstep as smoothstepNode,
} from 'three/tsl';
import { ROAD_TEMPLATES, ROAD_LAYER_COLORS } from '../generator/roadTemplates.js';

// 非车道层相对路面的抬高量，用来形成路缘石
const CURB_HEIGHT = 0.15;
// 普通路段的裙边深度：要能遮住"路面高于地形"的最大填方（实测约 3.2m）
const SKIRT_DEPTH = 4.2;
// 跨河桥段的裙边更深，看起来才像桥梁结构而不是一张悬浮的板
const BRIDGE_SKIRT_DEPTH = 6.5;
// 交叉口补片颜色，比车行道略深，读起来像整体浇筑的路面
const JUNCTION_COLOR = '#2b3034';
// 路缘石：比人行道更亮的混凝土色，15cm 的立面才读得出来
const CURB_COLOR = '#93948d';
// 斑马线 / 停止线（与车道标线同色，白色涂料不纯白）
const CROSSWALK_COLOR = '#d9d6cc';
const CROSSWALK_STRIPE_WIDTH = 0.45;
const CROSSWALK_GAP = 0.6;
const CROSSWALK_STRIPES = 5;
const CROSSWALK_DEPTH =
  CROSSWALK_STRIPES * CROSSWALK_STRIPE_WIDTH + (CROSSWALK_STRIPES - 1) * CROSSWALK_GAP;
// 抬高 2cm：与路面留出深度差，避免共面闪烁
const CROSSWALK_LIFT = 0.02;

// 标准车道宽度（米）。实际车道数 = 车道层宽度 / 该值后取整
const LANE_WIDTH = 3.25;
// 标线颜色（sRGB）。白色涂料不是纯白，纯白在阳光直射下会过曝成一条发光的线
const MARKING_WHITE = '#d9d6cc';
const MARKING_YELLOW = '#c9a63f';
// 箭头 / 虚线周期（米）：3m 实线 + 6m 间隔
const DASH_CYCLE = 9;
const DASH_LENGTH = 3;

/** 取（或创建）某一层的顶点缓冲 */
function getBucket(map, key) {
  let bucket = map.get(key);
  if (!bucket) {
    bucket = { positions: [], indices: [], marks: null };
    map.set(key, bucket);
  }
  return bucket;
}

/**
 * 车道层在横断面上的外边界（相对中心线的米制偏移）
 * 斑马线要横跨整条车行道；人行道与绿化带不铺斑马线
 */
function getCarriagewaySpan(template, roadWidth) {
  let cursor = -roadWidth / 2;
  let left = Infinity;
  let right = -Infinity;
  for (const layer of template.layers) {
    const layerLeft = cursor;
    const layerRight = cursor + layer.width;
    cursor = layerRight;
    if (layer.type === 'carriageway') {
      left = Math.min(left, layerLeft);
      right = Math.max(right, layerRight);
    }
  }
  if (!Number.isFinite(left) || right - left < 3) return null;
  return { left, right };
}

/** 交叉口质心预处理：斑马线要靠它找到"这个路口在哪" */
function prepareJunctions(intersections) {
  if (!intersections?.length) return [];
  return intersections.map((item) => {
    const polygon = item.polygon || [];
    let cx = 0;
    let cz = 0;
    for (const p of polygon) {
      cx += p[0];
      cz += p[1];
    }
    const count = Math.max(1, polygon.length);
    return { polygon, cx: cx / count, cz: cz / count };
  });
}

/** 找离端点最近的路口；超过阈值说明这条路的端点不在路口上 */
function nearestJunction(junctions, x, z, maxDistance = 90) {
  let best = null;
  let bestDistance = maxDistance;
  for (const junction of junctions) {
    const distance = Math.hypot(junction.cx - x, junction.cz - z);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = junction;
    }
  }
  return best;
}

/**
 * 写入一个顶点，返回它在所属缓冲里的下标
 *
 * mark 与顶点在同一处写入，是为了根除一类隐蔽 bug：
 * 如果标线数据在别的地方单独 push，一旦某条代码路径加了顶点却忘了加标线，
 * 整条属性数组就会从那里开始整体错位，表现是标线乱飞、且极难定位。
 * 放在一起写，结构上就不可能不同步。
 *
 * @param {Array|null} mark [横断面 0~1, 沿路里程, 车道数, 车道层宽度, 是否双向]
 *                          传 null 时写入 -1 作为"非路面"哨兵（裙边、路缘立面）
 */
function addVertex(bucket, x, y, z, mark = null) {
  const index = bucket.positions.length / 3;
  bucket.positions.push(x, y, z);
  if (bucket.marks) {
    if (mark) {
      bucket.marks.push(mark[0], mark[1], mark[2], mark[3], mark[4]);
    } else {
      bucket.marks.push(-1, 0, 0, 0, 0);
    }
  }
  return index;
}

function addTriangle(bucket, a, b, c) {
  bucket.indices.push(a, b, c);
}

/**
 * 车道层标线材质（P10）
 *
 * 所有参数都来自逐顶点属性，没有 uniform —— 因为全城主干路和支路
 * 共用同一个 mesh，车道数不一样，不可能用一个全局常量表达。
 */
function buildRoadMarkingColorNode(baseColor) {
  // 传进来的是 THREE.Color（从十六进制构造时已经转到线性空间），
  // 必须显式转成 vec3 节点才能参与节点运算 —— Color 上没有 .mul()
  const base = vec3(baseColor.r, baseColor.g, baseColor.b);

  // x: 横断面 0~1（-1 = 非路面）；y: 沿路里程（米）
  const markUv = attribute('aMarkUv', 'vec2');
  // x: 车道数；y: 车道层宽度（米）；z: 是否双向（1 = 道路中心需要黄色双实线）
  const style = attribute('aMarkStyle', 'vec3');

  const across01 = markUv.x;
  const along = markUv.y;
  const laneCount = style.x;
  const laneWidthTotal = style.y;
  const twoWay = style.z;

  // 只有路面顶点的横断面坐标落在 [0,1]，裙边与路缘立面是 -1
  const isSurface = step(float(0), across01).mul(step(across01, float(1)));

  // 0~1 还原成米制横向位置，再按车道数等分成车道
  const acrossMeters = across01.mul(laneWidthTotal);
  const laneWidth = laneWidthTotal.div(laneCount);

  // 标线宽 15cm，抗锯齿过渡带只给 4cm。
  // 过渡带不能给宽，否则线的边缘会糊成一条毛边，看起来像地面积灰
  const LINE_HALF = 0.075;
  const lineBand = (distance) =>
    smoothstepNode(float(LINE_HALF), float(LINE_HALF + 0.04), distance).oneMinus();

  // 最近的车道分界线下标。round(x) = floor(x + 0.5)
  const boundaryIndex = floor(acrossMeters.div(laneWidth).add(float(0.5)));
  const toBoundary = abs(acrossMeters.sub(boundaryIndex.mul(laneWidth)));
  const dividerMask = lineBand(toBoundary);

  // 最外侧两条分界线正好落在车道层边缘，它们是实线（路缘侧边线）；
  // 中间的分界线是虚线。第一批实现里另外画了一组 0.3m 的边线，
  // 结果和边缘虚线叠在一起变成双线 —— 这个分支就是为了避开那个重叠
  const isOuter = max(
    step(boundaryIndex, float(0.5)),
    step(laneCount.sub(float(0.5)), boundaryIndex)
  );

  // 虚线：沿里程按 3m 实 + 6m 空循环
  const dashPhase = fract(along.div(float(DASH_CYCLE))).mul(float(DASH_CYCLE));
  const dashMask = smoothstepNode(
    float(DASH_LENGTH),
    float(DASH_LENGTH + 0.35),
    dashPhase
  ).oneMinus();

  const whiteRaw = dividerMask.mul(max(dashMask, isOuter));

  // 双向道路的中心黄色双实线：两条线分别在中心两侧 0.12m 处
  const fromCenter = abs(acrossMeters.sub(laneWidthTotal.mul(float(0.5))));
  const toYellow = abs(fromCenter.sub(float(0.12)));
  const yellowRaw = twoWay.mul(lineBand(toYellow));
  // 中心附近抑制白色分界线，否则黄双实线旁边还会多一条白虚线
  const nearCenter = smoothstepNode(float(0.22), float(0.32), fromCenter).oneMinus();
  const whiteSuppressed = whiteRaw.mul(float(1).sub(twoWay.mul(nearCenter)));

  // 远景淡出：一个像素跨过 0.25m 以上时，15cm 的标线已无法表达，
  // 继续画只会让整条路闪成虚线。淡出后远处就是干净的沥青
  const pixelAcross = fwidth(acrossMeters);
  const markFade = smoothstepNode(float(0.25), float(0.7), pixelAcross).oneMinus();
  const whiteFinal = whiteSuppressed.mul(isSurface).mul(markFade);
  const yellowFinal = yellowRaw.mul(isSurface).mul(markFade);

  // 沥青本身的颗粒感。路面的反照率很低（0.05~0.1），
  // 但完全均匀的色块看起来像塑料，需要一点点逐像素扰动
  const grainCell = floor(vec2(positionWorld.x, positionWorld.z).mul(1.7));
  const grain = fract(
    sin(dot(grainCell, vec2(12.9898, 78.233))).mul(float(43758.5453))
  );
  const grainFade = smoothstepNode(float(0.3), float(0.9), fwidth(positionWorld.x)).oneMinus();
  const asphalt = base.mul(
    mix(float(0.5), grain, grainFade).sub(float(0.5)).mul(float(0.12)).add(float(1))
  );

  const white = new Color(MARKING_WHITE);
  const yellow = new Color(MARKING_YELLOW);

  const withWhite = mix(asphalt, vec3(white.r, white.g, white.b), whiteFinal);
  return mix(withWhite, vec3(yellow.r, yellow.g, yellow.b), yellowFinal);
}

export class RoadMeshBuilder {
  constructor() {
    this.object3d = new Group();
    // { mesh, geometry, material }[]
    this.items = [];
  }

  /**
   * @param {object} city dataSource.generateTile() 的产物，需要 city.roads 与 city.intersections
   */
  build(city) {
    const roads = city.roads || [];
    if (!roads.length) return this.object3d;

    // key = 层类型（sidewalk / carriageway / ...）或 'junction'
    const buckets = new Map();

    for (const road of roads) {
      this.addRoad(buckets, road);
    }
    // 斑马线依赖路口多边形定位，必须在路口补片之前算好
    this.addCrosswalks(buckets, roads, city.intersections);
    this.addIntersections(buckets, city.intersections);

    for (const [key, bucket] of buckets) {
      if (bucket.indices.length === 0) continue;

      const vertexCount = bucket.positions.length / 3;

      const geometry = new BufferGeometry();
      geometry.setAttribute(
        'position',
        new BufferAttribute(Float32Array.from(bucket.positions), 3)
      );

      // 车道层才有标线属性。缺了的顶点会被 addVertex 写成 -1 哨兵，
      // 这里再断言一次，避免"属性数组与顶点数不一致"这种只在 GPU 上炸的错
      if (bucket.marks) {
        if (bucket.marks.length / 5 !== vertexCount) {
          console.warn(
            `[3D] ${key} 标线属性数量与顶点数不一致：${bucket.marks.length / 5} vs ${vertexCount}`
          );
        } else {
          const markUv = new Float32Array(vertexCount * 2);
          const markStyle = new Float32Array(vertexCount * 3);
          for (let i = 0; i < vertexCount; i++) {
            markUv[i * 2] = bucket.marks[i * 5];
            markUv[i * 2 + 1] = bucket.marks[i * 5 + 1];
            markStyle[i * 3] = bucket.marks[i * 5 + 2];
            markStyle[i * 3 + 1] = bucket.marks[i * 5 + 3];
            markStyle[i * 3 + 2] = bucket.marks[i * 5 + 4];
          }
          geometry.setAttribute('aMarkUv', new BufferAttribute(markUv, 2));
          geometry.setAttribute('aMarkStyle', new BufferAttribute(markStyle, 3));
        }
      }

      geometry.setIndex(new BufferAttribute(Uint32Array.from(bucket.indices), 1));
      geometry.computeVertexNormals();
      geometry.computeBoundingSphere();

      const color = new Color(
        key === 'junction'
          ? JUNCTION_COLOR
          : key === 'crosswalk'
            ? CROSSWALK_COLOR
            : key === 'curb'
              ? CURB_COLOR
              : ROAD_LAYER_COLORS[key] || '#4a5056'
      );
      const material = new MeshStandardNodeMaterial({
        color,
        roughness: 0.95,
        metalness: 0.02,
        // 双面渲染：竖立面与扇形三角化的绕序在不同朝向下不一致，
        // 单面会在局部出现空洞。代价很小，先以正确性优先
        side: DoubleSide,
      });

      // 车行道：颜色由标线节点图接管；其余层保持单色
      if (geometry.getAttribute('aMarkUv')) {
        material.colorNode = buildRoadMarkingColorNode(color);
        // 标线是反光涂料，比沥青光滑；这里统一给一个中间值，
        // 逐像素区分沥青与涂料的收益很小，不值得再加一张遮罩
        material.roughness = 0.78;
      } else if (key === 'crosswalk') {
        material.roughness = 0.7;
      }

      const mesh = new Mesh(geometry, material);
      mesh.name = `road-${key}`;
      mesh.receiveShadow = true;
      // 路面本身投影意义不大，还会让路缘石立面产生自阴影噪点
      mesh.castShadow = false;

      this.object3d.add(mesh);
      this.items.push({ mesh, geometry, material });
    }

    return this.object3d;
  }

  /**
   * 放样一条道路的横断面
   * @param {Map} buckets 分层缓冲
   * @param {object} road 三维道路（centerline 为折线）
   */
  addRoad(buckets, road) {
    const template = ROAD_TEMPLATES[road.templateId] || ROAD_TEMPLATES.local;
    const pts = road.centerline;
    if (!pts || pts.length < 2) return;

    const halfWidth = road.width / 2;
    const skirtDepth = road.bridge ? BRIDGE_SKIRT_DEPTH : SKIRT_DEPTH;

    // 1. 把模板的层按顺序累加成"相对中心线的横向偏移区间"
    //    例：主干路 42m → [-21,-16.5] 人行道、[-16.5,-14.5] 绿化带、[-14.5,-1.5] 车道 …
    const specs = [];
    let cursor = -halfWidth;
    for (const layer of template.layers) {
      const left = cursor;
      const right = cursor + layer.width;
      cursor = right;
      specs.push({
        type: layer.type,
        left,
        right,
        // 车道层是基准面，其余层抬高形成路缘石
        dy: layer.type === 'carriageway' ? 0 : CURB_HEIGHT,
      });
    }
    if (!specs.length) return;

    // 1b. 车道层的标线参数：车道数由宽度推出来，不需要额外配置。
    //     模板里只有一条车行道时（支路），这条路的中心就是双向行驶的分界线，
    //     需要一条黄色双实线；有两条车行道时中心是中央分隔带，不画黄线。
    const carriagewaySpecs = specs.filter((spec) => spec.type === 'carriageway');
    const twoWay = carriagewaySpecs.length === 1 ? 1 : 0;
    for (const spec of carriagewaySpecs) {
      const layerWidth = spec.right - spec.left;
      spec.laneCount = Math.max(1, Math.round(layerWidth / LANE_WIDTH));
      spec.layerWidth = layerWidth;
      spec.twoWay = twoWay;
    }

    // 标线缓冲必须先建好，再开始往这个桶里写任何顶点（见 addVertex 的说明）
    for (const spec of carriagewaySpecs) {
      const bucket = getBucket(buckets, spec.type);
      if (!bucket.marks) bucket.marks = [];
    }

    // 2. 预计算每个站点的位置、水平法线与沿程里程
    //    （切线绕 y 轴旋转 90° 得法线；里程用于虚线相位）
    const stations = [];
    let travelled = 0;
    for (let k = 0; k < pts.length; k++) {
      const p = pts[k];
      const prev = pts[Math.max(k - 1, 0)];
      const next = pts[Math.min(k + 1, pts.length - 1)];
      let tx = next[0] - prev[0];
      let tz = next[2] - prev[2];
      const len = Math.hypot(tx, tz) || 1;
      tx /= len;
      tz /= len;
      if (k > 0) {
        travelled += Math.hypot(p[0] - prev[0], p[2] - prev[2]);
      }
      stations.push({ x: p[0], y: p[1], z: p[2], nx: -tz, nz: tx, along: travelled });
    }

    // 3. 每层一个缓冲，保证同一层类型最终合并成同一个 mesh
    const layerBuckets = specs.map((spec) => getBucket(buckets, spec.type));

    // 4. 顶面顶点：每站点、每层、左右两条边
    const topIndices = [];
    for (let k = 0; k < stations.length; k++) {
      const s = stations[k];
      const row = [];
      for (let li = 0; li < specs.length; li++) {
        const spec = specs[li];
        const bucket = layerBuckets[li];
        const y = s.y + spec.dy;
        // 车道层左右边缘分别对应横断面 0 与 1，其余层传 null 得 -1 哨兵
        const leftMark = spec.laneCount
          ? [0, s.along, spec.laneCount, spec.layerWidth, spec.twoWay]
          : null;
        const rightMark = spec.laneCount
          ? [1, s.along, spec.laneCount, spec.layerWidth, spec.twoWay]
          : null;

        const leftIndex = addVertex(
          bucket,
          s.x + s.nx * spec.left,
          y,
          s.z + s.nz * spec.left,
          leftMark
        );
        const rightIndex = addVertex(
          bucket,
          s.x + s.nx * spec.right,
          y,
          s.z + s.nz * spec.right,
          rightMark
        );
        row.push([leftIndex, rightIndex]);
      }
      topIndices.push(row);
    }

    // 5. 顶面：相邻站点之间连成四边形
    for (let k = 0; k < stations.length - 1; k++) {
      for (let li = 0; li < specs.length; li++) {
        const bucket = layerBuckets[li];
        const [a0, a1] = topIndices[k][li];
        const [b0, b1] = topIndices[k + 1][li];
        addTriangle(bucket, a0, b0, b1);
        addTriangle(bucket, a0, b1, a1);
      }
    }

    // 6. 侧壁：相邻层高度不同处补立面，最外侧补路基裙边
    //    内侧 15cm 的矮墙是路缘石，单独进 curb 批次，颜色比人行道更亮。
    //    低侧不再重复生成（高侧已经补过），省掉一批零高度三角形
    const curbBucket = getBucket(buckets, 'curb');
    for (let k = 0; k < stations.length - 1; k++) {
      for (let li = 0; li < specs.length; li++) {
        const spec = specs[li];
        const bucket = layerBuckets[li];

        const leftNeighbor = li > 0 ? specs[li - 1] : null;
        if (!leftNeighbor) {
          // 最外侧一路向下延伸成路基
          this.addWall(
            bucket,
            stations[k],
            stations[k + 1],
            spec.left,
            spec.dy,
            -skirtDepth
          );
        } else if (leftNeighbor.dy < spec.dy) {
          this.addWall(
            curbBucket,
            stations[k],
            stations[k + 1],
            spec.left,
            spec.dy,
            leftNeighbor.dy
          );
        }

        const rightNeighbor = li < specs.length - 1 ? specs[li + 1] : null;
        if (!rightNeighbor) {
          this.addWall(
            bucket,
            stations[k],
            stations[k + 1],
            spec.right,
            spec.dy,
            -skirtDepth
          );
        } else if (rightNeighbor.dy < spec.dy) {
          this.addWall(
            curbBucket,
            stations[k],
            stations[k + 1],
            spec.right,
            spec.dy,
            rightNeighbor.dy
          );
        }
      }
    }
  }

  /**
   * 在某个横向偏移处生成一段竖直立面
   * @param {number} offset 相对中心线的横向偏移
   * @param {number} topDy 顶边相对路面基准的高度
   * @param {number} bottomDy 底边相对路面基准的高度（负值表示向下）
   */
  addWall(bucket, s0, s1, offset, topDy, bottomDy) {
    const x0 = s0.x + s0.nx * offset;
    const z0 = s0.z + s0.nz * offset;
    const x1 = s1.x + s1.nx * offset;
    const z1 = s1.z + s1.nz * offset;

    const a = addVertex(bucket, x0, s0.y + topDy, z0);
    const b = addVertex(bucket, x1, s1.y + topDy, z1);
    const c = addVertex(bucket, x1, s1.y + bottomDy, z1);
    const d = addVertex(bucket, x0, s0.y + bottomDy, z0);

    addTriangle(bucket, a, b, c);
    addTriangle(bucket, a, c, d);
  }

  /**
   * 斑马线与停止线
   *
   * 每条道路的两端都生成一组，而不是按路口去重：
   *   一个四岔路口有四个来向，本来就该有四条斑马线。
   * 位置由"路口多边形沿该道路方向的支撑距离"决定，
   *   不依赖道路等级或固定偏移，宽窄路口都能贴边。
   */
  addCrosswalks(buckets, roads, intersections) {
    const junctions = prepareJunctions(intersections);
    if (!junctions.length) return;

    const bucket = getBucket(buckets, 'crosswalk');

    for (const road of roads) {
      // 桥面不画斑马线
      if (road.bridge) continue;
      const template = ROAD_TEMPLATES[road.templateId] || ROAD_TEMPLATES.local;
      const span = getCarriagewaySpan(template, road.width);
      if (!span) continue;

      const pts = road.centerline;
      if (!pts || pts.length < 2) continue;

      // 起点端：来车方向是从路段驶向路口，停止线在右侧半幅
      this.addCrosswalkAt(bucket, pts[0], pts[1], junctions, span, 1);
      // 终点端：方向反过来
      this.addCrosswalkAt(
        bucket,
        pts[pts.length - 1],
        pts[pts.length - 2],
        junctions,
        span,
        -1
      );
    }
  }

  /**
   * 在一条道路的某一端生成斑马线与停止线
   * @param {number} approachSide 1 = 起点端（来车沿 +along 反方向驶入路口），-1 = 终点端
   */
  addCrosswalkAt(bucket, endpoint, innerPoint, junctions, span, approachSide) {
    const junction = nearestJunction(junctions, endpoint[0], endpoint[2]);
    if (!junction) return;

    let dx = innerPoint[0] - endpoint[0];
    let dz = innerPoint[2] - endpoint[2];
    const segmentLength = Math.hypot(dx, dz);
    // 太短的路段放不下斑马线 + 停止线，直接跳过
    if (segmentLength < 12) return;
    dx /= segmentLength;
    dz /= segmentLength;

    // 路口多边形在该方向上的支撑距离 = 路口边缘离节点中心多远
    let junctionEdge = 0;
    for (const p of junction.polygon) {
      junctionEdge = Math.max(
        junctionEdge,
        (p[0] - endpoint[0]) * dx + (p[1] - endpoint[2]) * dz
      );
    }
    junctionEdge = Math.max(0, junctionEdge);

    const bandStart = junctionEdge + 0.9;
    if (bandStart + CROSSWALK_DEPTH + 2.6 > segmentLength * 0.8) return;

    const normalX = -dz;
    const normalZ = dx;
    const y = endpoint[1] + CROSSWALK_LIFT;
    // 斑马线横跨车行道，两侧各留 0.5m，不压到路缘石
    const acrossLeft = span.left + 0.5;
    const acrossRight = span.right - 0.5;

    // 条纹的长边横跨车行道，短边沿车行方向排列
    for (let i = 0; i < CROSSWALK_STRIPES; i++) {
      const stripeCenter =
        bandStart +
        CROSSWALK_STRIPE_WIDTH * 0.5 +
        i * (CROSSWALK_STRIPE_WIDTH + CROSSWALK_GAP);
      this.addRoadPatch(
        bucket,
        endpoint,
        y,
        dx,
        dz,
        normalX,
        normalZ,
        acrossLeft,
        acrossRight,
        stripeCenter - CROSSWALK_STRIPE_WIDTH * 0.5,
        stripeCenter + CROSSWALK_STRIPE_WIDTH * 0.5
      );
    }

    // 停止线：斑马线外侧 1m，只画来车方向那半幅
    const stopNear = bandStart + CROSSWALK_DEPTH + 1.0;
    const stopFar = stopNear + 0.45;
    const spanCenter = (span.left + span.right) * 0.5;
    const stopLeft = approachSide > 0 ? span.left + 0.3 : spanCenter;
    const stopRight = approachSide > 0 ? spanCenter : span.right - 0.3;
    this.addRoadPatch(
      bucket,
      endpoint,
      y,
      dx,
      dz,
      normalX,
      normalZ,
      stopLeft,
      stopRight,
      stopNear,
      stopFar
    );
  }

  /** 在水平面上铺一块矩形（across 为横向米制偏移，along 为沿路方向米制偏移） */
  addRoadPatch(bucket, origin, y, dx, dz, nx, nz, acrossMin, acrossMax, alongMin, alongMax) {
    const x = origin[0];
    const z = origin[2];
    const corner = (across, along) =>
      addVertex(
        bucket,
        x + nx * across + dx * along,
        y,
        z + nz * across + dz * along
      );

    const a = corner(acrossMin, alongMin);
    const b = corner(acrossMax, alongMin);
    const c = corner(acrossMax, alongMax);
    const d = corner(acrossMin, alongMax);

    addTriangle(bucket, a, b, c);
    addTriangle(bucket, a, c, d);
  }

  /**
   * 交叉口补片：把凸包多边形按扇形三角化
   * @param {Array} intersections generator/intersections 的产物
   */
  addIntersections(buckets, intersections) {
    if (!intersections?.length) return;

    const bucket = getBucket(buckets, 'junction');

    for (const item of intersections) {
      const polygon = item.polygon;
      if (!polygon || polygon.length < 3) continue;

      // 质心作为扇形中心
      let cx = 0;
      let cz = 0;
      for (const p of polygon) {
        cx += p[0];
        cz += p[1];
      }
      cx /= polygon.length;
      cz /= polygon.length;

      const center = addVertex(bucket, cx, item.y, cz);
      const ring = polygon.map((p) => addVertex(bucket, p[0], item.y, p[1]));

      for (let i = 0; i < ring.length; i++) {
        addTriangle(bucket, center, ring[i], ring[(i + 1) % ring.length]);
      }
    }
  }

  dispose() {
    for (const item of this.items) {
      this.object3d.remove(item.mesh);
      item.geometry.dispose();
      item.material.dispose();
    }
    this.items = [];
  }
}
