import * as THREE from 'three';
import { hash2, toFaceted } from '../utils/geometry';

/**
 * 植被低模几何工厂（纯几何构建，不依赖场景状态）
 *
 * 包含草簇、飘叶、针叶/阔叶树冠、灌木以及树干几何；所有几何都以地面为局部原点 y = 0，
 * 使用非索引三角形 + computeVertexNormals 保留低模块面感。
 */

/**
 * 一簇草：5 片草叶绕中心散开，比单三角形更像草，实例化后仍然很便宜
 */
export function createGrassTuft() {
  const positions = [];
  const bladeCount = 5;

  for (let i = 0; i < bladeCount; i += 1) {
    const angle = (i / bladeCount) * Math.PI * 2;
    const radius = 0.03 + (i % 2) * 0.045;
    const offsetX = Math.cos(angle) * radius;
    const offsetZ = Math.sin(angle) * radius;
    const height = 0.26 + (i % 3) * 0.08;
    const width = 0.034;
    // 叶尖向外侧倒一点，避免整簇像一根钉
    const lean = offsetX * 0.9;
    const leanZ = offsetZ * 0.9;

    positions.push(
      offsetX - width, 0, offsetZ,
      offsetX + width, 0, offsetZ,
      offsetX + lean, height, offsetZ + leanZ,
    );
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * 单片飘叶几何：低模叶片轮廓
 *
 * - 沿 X 为叶长、Z 为叶宽，宽度按「基部收窄 → 中前部最宽 → 叶尖收尖」采样；
 * - 横向五列顶点（中脉 + 两侧中带 + 两侧叶缘）做出中脉隆起与叶缘起伏；
 * - 叶缘带轻微波浪和左右轻微不对称，叶基再接一小段叶柄；
 * - 非索引三角形 + computeVertexNormals 保留低模块面感，双面材质由调用方开启。
 */
export function createLeafGeometry() {
  // 叶片略大于写实尺寸，远景才看得清轮廓
  const L = 0.42;
  const W = 0.22;
  const SEGMENTS = 8;
  // 沿叶长的归一化半宽采样
  const WIDTH_PROFILE = [0.06, 0.46, 0.78, 0.96, 1, 0.88, 0.62, 0.32, 0.03];
  // 左右两侧略不对称，避免完全镜像的塑料感
  const SIDE_SCALE = { left: 1, right: 0.93 };

  const positions = [];
  const pushTri = (a, b, c) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  };
  const pushQuad = (a, b, c, d) => {
    pushTri(a, b, c);
    pushTri(a, c, d);
  };

  const stations = [];
  for (let i = 0; i <= SEGMENTS; i += 1) {
    const t = i / SEGMENTS;
    const x = (t - 0.5) * L;
    const halfWidth = (W / 2) * WIDTH_PROFILE[i];
    // 中脉轻微拱起并让叶尖略微上卷；两侧中带、叶缘逐级下落并带一点波浪
    const spineY = 0.014 * Math.sin(t * Math.PI) + 0.032 * t * t;
    const midY = spineY - 0.012;
    const edgeY = spineY - 0.024;
    const ripple = 0.008 * Math.sin(t * Math.PI * 3);
    const rippleR = 0.008 * Math.sin(t * Math.PI * 3 + 0.7);

    stations.push({
      center: [x, spineY, 0],
      midL: [x, midY, -halfWidth * 0.55],
      edgeL: [x, edgeY + ripple, -halfWidth * SIDE_SCALE.left],
      midR: [x, midY, halfWidth * 0.55 * SIDE_SCALE.right],
      edgeR: [x, edgeY + rippleR, halfWidth * SIDE_SCALE.right],
    });
  }

  for (let i = 0; i < SEGMENTS; i += 1) {
    const a = stations[i];
    const b = stations[i + 1];
    // 顶面朝 +Y 的绕序，配合双面材质保证两面都有正确明暗
    pushQuad(a.center, b.center, b.midL, a.midL);
    pushQuad(a.midL, b.midL, b.edgeL, a.edgeL);
    pushQuad(a.center, a.midR, b.midR, b.center);
    pushQuad(a.midR, a.edgeR, b.edgeR, b.midR);
  }

  // 叶柄：从叶基向后伸出一小段，略收细并微微下垂
  const stemLen = 0.075;
  const stemHalfW = 0.012;
  const stem = [
    {
      center: [-L / 2, -0.006, 0],
      left: [-L / 2, -0.006, -stemHalfW * 1.15],
      right: [-L / 2, -0.006, stemHalfW * 1.15],
    },
    {
      center: [-L / 2 - stemLen, -0.018, 0],
      left: [-L / 2 - stemLen, -0.018, -stemHalfW * 0.7],
      right: [-L / 2 - stemLen, -0.018, stemHalfW * 0.7],
    },
  ];
  pushQuad(stem[1].left, stem[0].left, stem[0].center, stem[1].center);
  pushQuad(stem[0].center, stem[0].right, stem[1].right, stem[1].center);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

// 合并多块非索引几何并重算法线，保留低模块面感
function mergeFacetedGeometries(parts) {
  const positions = [];
  parts.forEach((part) => {
    const source = part.index ? part.toNonIndexed() : part;
    const attr = source.attributes.position;
    for (let i = 0; i < attr.count; i += 1) {
      positions.push(attr.getX(i), attr.getY(i), attr.getZ(i));
    }
    if (source !== part) source.dispose();
    part.dispose();
  });
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  merged.computeVertexNormals();
  return merged;
}

// 变形低模球簇：用于阔叶树冠与灌木的团块结构
function createDeformedBlob({ radius, detail = 0, position, scale, jitter = 0.12, seed = 0 }) {
  const geometry = toFaceted(new THREE.IcosahedronGeometry(radius, detail));
  const attr = geometry.attributes.position;
  for (let i = 0; i < attr.count; i += 1) {
    const x = attr.getX(i);
    const y = attr.getY(i);
    const z = attr.getZ(i);
    // 基于坐标的确定性起伏：同一位置的非索引副本会得到相同偏移，不会裂缝
    const noise = 1 + jitter * (Math.sin((x + z) * 2.3 + seed * 3.1) * 0.6 + Math.sin(y * 3.1 + seed * 1.7) * 0.4);
    attr.setXYZ(i, x * noise * scale[0], y * noise * scale[1], z * noise * scale[2]);
  }
  attr.needsUpdate = true;
  geometry.translate(position[0], position[1], position[2]);
  return geometry;
}

// 针叶树冠配置：两套轮廓，F 型层多饱满、S 型疏朗修长
const CONIFER_VARIANTS = [
  {
    sides: 9,
    tiers: [
      { y: 0.88, radius: 1.45, height: 1.35, seed: 0.4 },
      { y: 1.42, radius: 1.18, height: 1.25, seed: 1.3 },
      { y: 1.92, radius: 0.92, height: 1.15, seed: 2.2 },
      { y: 2.4, radius: 0.66, height: 1.05, seed: 3.0 },
      { y: 2.84, radius: 0.42, height: 1.0, seed: 3.8 },
    ],
  },
  {
    sides: 8,
    tiers: [
      { y: 1.02, radius: 1.32, height: 1.25, seed: 4.7 },
      { y: 1.7, radius: 1.02, height: 1.2, seed: 5.4 },
      { y: 2.34, radius: 0.72, height: 1.1, seed: 6.1 },
      { y: 2.92, radius: 0.44, height: 1.05, seed: 6.7 },
    ],
  },
];

/**
 * 针叶树冠：5/4 层错落垂枝裙摆
 * 每层是「外圈下垂枝 → 中圈收拢 → 尖顶」两段式锥裙，并封底避免仰视空心；
 * 局部原点在树根地面，树冠从约 1m 高度开始。
 */
export function createConiferCrownGeometry(variant = 0) {
  const config = CONIFER_VARIANTS[variant % CONIFER_VARIANTS.length];
  const { sides, tiers } = config;
  const positions = [];
  const pushTri = (a, b, c) => positions.push(...a, ...b, ...c);

  tiers.forEach((tier, tierIndex) => {
    const twist = tierIndex * 0.55 + tier.seed * 0.3;
    const buildRing = (radiusScale, yOffset, angleTwist, noiseSeed) => {
      const ring = [];
      for (let i = 0; i < sides; i += 1) {
        const angle = twist + angleTwist + (i / sides) * Math.PI * 2;
        const radiusNoise = 0.85 + 0.32 * hash2(noiseSeed + i * 1.7, tierIndex * 2.3);
        const droop = -0.16 * hash2(noiseSeed * 1.4 + i * 2.1, tierIndex * 1.1);
        const radius = tier.radius * radiusScale * radiusNoise;
        ring.push([
          Math.cos(angle) * radius,
          tier.y + yOffset + droop,
          Math.sin(angle) * radius,
        ]);
      }
      return ring;
    };

    const baseRing = buildRing(1, 0, 0, tier.seed);
    const midRing = buildRing(0.58, tier.height * 0.46, 0.22, tier.seed + 2.6);
    const apex = [
      Math.cos(tier.seed) * 0.06,
      tier.y + tier.height,
      Math.sin(tier.seed) * 0.05,
    ];
    const capCenter = [0, tier.y + 0.18, 0];

    for (let i = 0; i < sides; i += 1) {
      const next = (i + 1) % sides;
      const a = baseRing[i];
      const b = baseRing[next];
      const c = midRing[i];
      const d = midRing[next];
      // 下段裙摆 + 上段收尖，绕序保证法线朝外
      pushTri(a, c, b);
      pushTri(b, c, d);
      pushTri(c, apex, d);
      pushTri(capCenter, a, b);
    }
  });

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

// 阔叶树冠配置：A 型偏圆伞形，B 型更高挑且偏冠
const BROADLEAF_VARIANTS = [
  [
    { radius: 1.05, detail: 1, position: [0.05, 2.35, 0], scale: [1.05, 0.95, 1], jitter: 0.12, seed: 1 },
    { radius: 0.82, detail: 1, position: [0.82, 2.05, 0.15], scale: [1, 0.9, 0.95], jitter: 0.14, seed: 2 },
    { radius: 0.8, detail: 1, position: [-0.78, 2.1, -0.22], scale: [0.98, 0.92, 1], jitter: 0.14, seed: 3 },
    { radius: 0.72, detail: 0, position: [0.08, 2.72, -0.52], scale: [1, 0.9, 0.95], jitter: 0.15, seed: 4 },
    { radius: 0.7, detail: 0, position: [-0.12, 1.95, 0.7], scale: [1.05, 0.88, 0.95], jitter: 0.15, seed: 5 },
    { radius: 0.66, detail: 0, position: [0.35, 2.8, 0.48], scale: [1, 0.88, 0.9], jitter: 0.15, seed: 6 },
  ],
  [
    { radius: 0.98, detail: 1, position: [0, 2.55, 0], scale: [0.95, 1.05, 0.95], jitter: 0.13, seed: 7.1 },
    { radius: 0.78, detail: 1, position: [0.72, 2.2, 0.22], scale: [1, 0.88, 0.95], jitter: 0.14, seed: 7.8 },
    { radius: 0.7, detail: 0, position: [-0.66, 2.35, -0.16], scale: [1, 0.9, 1], jitter: 0.15, seed: 8.4 },
    { radius: 0.62, detail: 0, position: [0.18, 3.05, -0.28], scale: [0.95, 0.9, 0.9], jitter: 0.16, seed: 9.1 },
    { radius: 0.56, detail: 0, position: [-0.22, 1.92, 0.5], scale: [1.03, 0.86, 0.94], jitter: 0.16, seed: 9.8 },
  ],
];

// 阔叶树冠：多团块错落叠合，形成不规则伞形轮廓
export function createBroadleafCrownGeometry(variant = 0) {
  const lobes = BROADLEAF_VARIANTS[variant % BROADLEAF_VARIANTS.length];
  return mergeFacetedGeometries(lobes.map((lobe) => createDeformedBlob(lobe)));
}

// 灌木配置：A 型矮宽，B 型高一点且带中心新梢
const SHRUB_VARIANTS = [
  [
    { radius: 0.46, detail: 1, position: [0, 0.42, 0], scale: [1.15, 0.85, 1], jitter: 0.16, seed: 1.2 },
    { radius: 0.35, detail: 0, position: [0.4, 0.3, 0.16], scale: [1, 0.82, 0.95], jitter: 0.17, seed: 2.1 },
    { radius: 0.34, detail: 0, position: [-0.37, 0.32, -0.12], scale: [1, 0.85, 1], jitter: 0.17, seed: 3.3 },
    { radius: 0.31, detail: 0, position: [0.06, 0.46, -0.36], scale: [1, 0.86, 0.94], jitter: 0.18, seed: 4.2 },
    { radius: 0.3, detail: 0, position: [-0.06, 0.28, 0.4], scale: [1.02, 0.82, 0.96], jitter: 0.18, seed: 5.1 },
  ],
  [
    { radius: 0.4, detail: 1, position: [0, 0.52, 0], scale: [0.95, 1.1, 0.9], jitter: 0.17, seed: 6.2 },
    { radius: 0.32, detail: 0, position: [0.36, 0.36, -0.14], scale: [1, 0.85, 0.92], jitter: 0.18, seed: 7.3 },
    { radius: 0.3, detail: 0, position: [-0.34, 0.34, 0.12], scale: [1, 0.88, 0.96], jitter: 0.18, seed: 8.1 },
    { radius: 0.26, detail: 0, position: [0.08, 0.78, -0.2], scale: [0.95, 0.9, 0.9], jitter: 0.19, seed: 8.9 },
    { radius: 0.24, detail: 0, position: [-0.04, 0.25, 0.34], scale: [1, 0.84, 0.94], jitter: 0.19, seed: 9.6 },
  ],
];

// 灌木：低矮多团块灌丛
export function createShrubGeometry(variant = 0) {
  const lobes = SHRUB_VARIANTS[variant % SHRUB_VARIANTS.length];
  return mergeFacetedGeometries(lobes.map((lobe) => createDeformedBlob(lobe)));
}

// 树干基部：轻微根盘外扩，避免树干像一根插在地上的棍子
function createTrunkBaseGeometry() {
  const trunk = toFaceted(new THREE.CylinderGeometry(0.11, 0.22, 1.9, 6, 1));
  trunk.translate(0, 0.95, 0);
  const root = toFaceted(new THREE.CylinderGeometry(0.22, 0.34, 0.34, 6, 1));
  root.translate(0, 0.17, 0);
  return mergeFacetedGeometries([trunk, root]);
}

export function createConiferTrunkGeometry() {
  return createTrunkBaseGeometry();
}

// 阔叶树干：在主干基础上加几根分叉枝条
export function createBroadleafTrunkGeometry() {
  const parts = [createTrunkBaseGeometry()];
  const branches = [
    { from: [0, 1.2, 0], to: [0.62, 2.05, 0.18], radius: 0.07 },
    { from: [0, 1.32, 0], to: [-0.58, 2.12, -0.22], radius: 0.065 },
    { from: [0, 1.42, 0], to: [0.05, 2.2, -0.58], radius: 0.06 },
    { from: [0, 1.25, 0], to: [-0.12, 2.0, 0.55], radius: 0.055 },
  ];

  branches.forEach(({ from, to, radius }) => {
    const start = new THREE.Vector3(from[0], from[1], from[2]);
    const end = new THREE.Vector3(to[0], to[1], to[2]);
    const direction = end.clone().sub(start);
    const length = direction.length();
    const branch = new THREE.CylinderGeometry(radius * 0.55, radius, length, 5, 1);
    branch.translate(0, length / 2, 0);
    const quaternion = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      direction.normalize(),
    );
    branch.applyMatrix4(
      new THREE.Matrix4().compose(start, quaternion, new THREE.Vector3(1, 1, 1)),
    );
    parts.push(toFaceted(branch));
  });

  return mergeFacetedGeometries(parts);
}
