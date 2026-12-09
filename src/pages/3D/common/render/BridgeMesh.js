/**
 * 桥梁结构与驳岸渲染
 *
 * 把生成层（generator/bridges.js）给出的构件记录变成几何：
 *   · 桥面梁：沿桥面两侧的竖带，给出"梁高"的视觉厚度
 *   · 栏杆：两道连续横杆（竖带）+ 实例化立柱
 *   · 桥墩：实例化长方体，从河床里长出来顶住桥面
 *   · 桥台：两岸的实体挡墙，收住路堤端头
 *   · 驳岸：沿河两侧的石砌护岸带
 *
 * 为什么横杆用"竖带"而不是圆管
 *   7km 桥梁如果按每段放样圆管，顶点数会翻十倍，而栏杆在画面里只有一两像素宽。
 *   竖带（上下两条边构成的四边形条带）已经能表达"连续水平线"，
 *   drawcall 与顶点数都低一个量级。立柱保留了实体，近景才有结构感。
 *
 * 合批
 *   桥面梁 + 桥台 → 1 个混凝土 Mesh
 *   栏杆横杆      → 1 个金属 Mesh
 *   桥墩          → 1 个 InstancedMesh
 *   栏杆立柱      → 1 个 InstancedMesh
 *   驳岸          → 1 个 Mesh
 *   合计 5 个 drawcall，与桥的数量无关。
 *
 * 双轨说明
 *   权宜：参数化箱体 + 条带
 *   真实做法：桥型与构件来自 BIM / 桥梁设计图，近景用 LOD 模型，
 *     栏杆与伸缩缝等定型件用实例化族库
 */

import {
  Group,
  Mesh,
  InstancedMesh,
  BufferGeometry,
  BufferAttribute,
  MeshStandardNodeMaterial,
  Object3D,
  Color,
  BoxGeometry,
  Matrix4,
  Vector3,
  Quaternion,
  Euler,
  DoubleSide,
} from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BRIDGE_RAILING, DEFAULT_BRIDGE_PARAMS } from '../generator/bridges.js';

/** 由 positions + indices 组装几何体（法线统一在合并后计算） */
function buildGeometry(positions, indices) {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(Float32Array.from(positions), 3));
  geometry.setIndex(new BufferAttribute(Uint32Array.from(indices), 1));
  return geometry;
}

/** 单位盒，底面坐在 y=0；实例只需给缩放与旋转 */
function unitBox() {
  const geometry = new BoxGeometry(1, 1, 1);
  geometry.translate(0, 0.5, 0);
  return geometry;
}

/** 把桥面折线转成带水平法线的站点 */
function deckStations(deckPoints) {
  const stations = [];
  for (let i = 0; i < deckPoints.length; i++) {
    const p = deckPoints[i];
    const prev = deckPoints[Math.max(i - 1, 0)];
    const next = deckPoints[Math.min(i + 1, deckPoints.length - 1)];
    let tx = next[0] - prev[0];
    let tz = next[2] - prev[2];
    const len = Math.hypot(tx, tz) || 1;
    tx /= len;
    tz /= len;
    stations.push({ x: p[0], y: p[1], z: p[2], nx: -tz, nz: tx });
  }
  return stations;
}

/** 一条竖带：沿站点折线、在给定横向偏移处，从 topDy 到 bottomDy */
function buildBand(stations, offset, topDy, bottomDy) {
  const positions = [];
  const indices = [];

  for (const s of stations) {
    // dy 相对桥面基准（车行道面），世界高度 = s.y + dy
    const x = s.x + s.nx * offset;
    const z = s.z + s.nz * offset;
    positions.push(x, s.y + topDy, z, x, s.y + bottomDy, z);
  }

  for (let i = 1; i < stations.length; i++) {
    const a = (i - 1) * 2;
    const b = i * 2;
    indices.push(a, b, b + 1, a, b + 1, a + 1);
  }

  return buildGeometry(positions, indices);
}

/** 桥面梁：两侧各一条竖带，从桥面下沿到梁底 */
function girderGeometries(deck, stations, girderDepth) {
  const offset = deck.width / 2 - 0.15;
  return [
    buildBand(stations, offset, 0.02, -girderDepth),
    buildBand(stations, -offset, 0.02, -girderDepth),
  ];
}

/** 栏杆横杆：两道高度各一条竖带，左右两侧共 4 条 */
function railGeometries(deck, stations) {
  const offset = deck.width / 2 - BRIDGE_RAILING.inset;
  const half = BRIDGE_RAILING.railThickness / 2;
  const geos = [];

  for (const height of BRIDGE_RAILING.railHeights) {
    const top = BRIDGE_RAILING.lift + height + half;
    const bottom = BRIDGE_RAILING.lift + height - half;
    geos.push(buildBand(stations, offset, top, bottom));
    geos.push(buildBand(stations, -offset, top, bottom));
  }

  return geos;
}

/** 把一个箱体按位置/旋转/尺寸烘进几何，供静态合批 */
function boxGeometryAt({ x, y, z, width, height, depth, rotation }) {
  const geometry = new BoxGeometry(width, height, depth);
  // 统一成 position-only，便于和条带几何合并
  geometry.deleteAttribute('uv');
  geometry.deleteAttribute('normal');

  const matrix = new Matrix4().compose(
    new Vector3(x, y + height / 2, z),
    new Quaternion().setFromEuler(new Euler(0, rotation || 0, 0)),
    new Vector3(1, 1, 1)
  );
  geometry.applyMatrix4(matrix);
  return geometry;
}

/** 驳岸：沿两侧岸线的竖带，顶在常水位之上、底探到水面之下 */
function revetmentGeometry(item) {
  const positions = [];
  const indices = [];
  const points = item.points;

  for (const p of points) {
    positions.push(p.x, p.top, p.z, p.x, p.bottom, p.z);
  }
  for (let i = 1; i < points.length; i++) {
    const a = (i - 1) * 2;
    const b = i * 2;
    indices.push(a, b, b + 1, a, b + 1, a + 1);
  }

  return buildGeometry(positions, indices);
}

export class BridgeMesh {
  constructor() {
    this.object3d = new Group();
    this.items = [];
    this.materials = [];
    this.counts = { piers: 0, posts: 0, decks: 0, revetments: 0 };
  }

  /**
   * @param {object} city dataSource.generateTile() 的产物，需要 city.bridges
   */
  build(city) {
    const data = city.bridges;
    if (!data) return this.object3d;

    const concrete = new MeshStandardNodeMaterial({
      color: new Color('#7d786d'),
      roughness: 0.93,
      metalness: 0.02,
      side: DoubleSide,
    });
    const metal = new MeshStandardNodeMaterial({
      color: new Color('#5a6168'),
      roughness: 0.5,
      metalness: 0.55,
      side: DoubleSide,
    });
    const stone = new MeshStandardNodeMaterial({
      color: new Color('#6b6458'),
      roughness: 0.96,
      metalness: 0.01,
      side: DoubleSide,
    });
    this.materials.push(concrete, metal, stone);

    // ---- 1. 混凝土静态：桥面梁 + 桥台 ----
    const concreteParts = [];
    for (const deck of data.decks || []) {
      const stations = deckStations(deck.deck);
      if (stations.length < 2) continue;
      concreteParts.push(...girderGeometries(deck, stations, DEFAULT_BRIDGE_PARAMS.girderDepth));
    }
    for (const abutment of data.abutments || []) {
      concreteParts.push(boxGeometryAt(abutment));
    }
    this.pushStatic(concreteParts, concrete, 'bridge-concrete');

    // ---- 2. 金属静态：栏杆横杆 ----
    const railParts = [];
    for (const deck of data.decks || []) {
      const stations = deckStations(deck.deck);
      if (stations.length < 2) continue;
      railParts.push(...railGeometries(deck, stations));
    }
    this.pushStatic(railParts, metal, 'bridge-railing');

    // ---- 3. 桥墩 ----
    this.pushInstances(data.piers, concrete, 'bridge-pier', (pier) => ({
      position: [pier.x, pier.y, pier.z],
      rotation: pier.rotation,
      scale: [pier.width, pier.height, pier.depth],
    }));

    // ---- 4. 栏杆立柱 ----
    this.pushInstances(data.posts, metal, 'bridge-post', (post) => ({
      position: [post.x, post.y, post.z],
      rotation: post.rotation,
      scale: [0.1, post.height, 0.1],
    }));

    // ---- 5. 驳岸 ----
    const revetmentParts = (data.revetments || [])
      .filter((item) => item.points?.length >= 2)
      .map(revetmentGeometry);
    this.pushStatic(revetmentParts, stone, 'river-revetment');

    this.counts = {
      piers: data.piers?.length || 0,
      posts: data.posts?.length || 0,
      decks: data.decks?.length || 0,
      revetments: data.revetments?.length || 0,
    };

    return this.object3d;
  }

  /** 合并多个几何体成一个 Mesh；空数组直接跳过 */
  pushStatic(parts, material, name) {
    if (!parts.length) return;

    const merged = mergeGeometries(parts, false);
    // 合并后统一算法线：条带原本没有法线，箱体也主动删掉了
    for (const part of parts) part.dispose();
    if (!merged) return;

    merged.computeVertexNormals();
    merged.computeBoundingSphere();

    const mesh = new Mesh(merged, material);
    mesh.name = name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    this.object3d.add(mesh);
    this.items.push({ mesh, geometry: merged });
  }

  /** 把记录列表变成实例化箱体 */
  pushInstances(list, material, name, resolve) {
    if (!list?.length) return;

    const geometry = unitBox();
    const mesh = new InstancedMesh(geometry, material, list.length);
    mesh.name = name;

    const dummy = new Object3D();
    for (let i = 0; i < list.length; i++) {
      const transform = resolve(list[i]);
      dummy.position.set(...transform.position);
      dummy.rotation.set(0, transform.rotation || 0, 0);
      dummy.scale.set(...transform.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }

    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();

    this.object3d.add(mesh);
    this.items.push({ mesh, geometry });
  }

  getCounts() {
    return this.counts;
  }

  dispose() {
    for (const item of this.items) {
      this.object3d.remove(item.mesh);
      item.geometry.dispose();
    }
    this.items = [];

    for (const material of this.materials) material.dispose();
    this.materials = [];
  }
}
