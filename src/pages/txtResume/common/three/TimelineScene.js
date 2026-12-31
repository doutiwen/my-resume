import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { palette } from './style/palette';
import {
  makeToon,
  makeMetal,
  makeGlow,
  makeGrass,
  makeSwayingToon,
  syncSunDirection,
  setRimEnabled,
  setGradientSteps,
  tickWind,
} from './style/materials';
import { sampleWindGust, windUniforms } from './style/wind';
import { createSky } from './style/sky';
import { createPostChain } from './style/post';
import {
  createStationBoard,
  computeTexelsPerUnit,
  createLabelAtlas,
  createMiniLabel,
} from './text/StationBoard';
import { timelineAsc, timelineSpan, periodNumber } from '../data/resume';
import { prefersReducedMotion } from '../composables/useReducedMotion';

/**
 * 时间线 3D 场景（正式页使用）
 *
 * 架构：
 * 1. 轨道：CatmullRom 曲线 + 石砌路基 + 木枕铜轨 + 石墩，Z 轴即时间；
 * 2. 站台：timelineAsc 每段经历一座站台（悬臂门架 + 站台板 + 铜边信息牌）；
 *    文字层单实例跟当前站，非当前站用共享图集的小标签；
 * 3. 环境：程序化天空与 PMREM、低模地形与山脊、实例化植被（顶点风摆）、飘叶与尘埃；
 * 4. 机位：总览 / 到站 / 沿轨飞行三态，由 focusStation / setCameraMode 驱动；
 * 5. 风格层：色板、材质（toon 色阶 + rim）、天空、后期、风场全部收在 style/ 下。
 *
 * 调参区集中在文件顶部：改机位、加宽量、草量、光照强度都不用进实现细节。
 */

// ---------- 调参区 ----------

// 黄昏侧光：仰角低（长阴影）、位于相机右前方（正面受光，背光面靠补光与边缘光抬起）
const SUN_DIR = new THREE.Vector3(-0.48, 0.34, 0.81).normalize();
const SUN_INTENSITY = 4.0;
const FILL_INTENSITY = 0.24;
const HEMI_INTENSITY = 0.3;
const ENV_INTENSITY = 0.35;

const CAMERA_POS = new THREE.Vector3(7.2, 5.6, 11.8);
const CAMERA_TARGET = new THREE.Vector3(0.2, 3.0, -1.4);
const CAMERA_FOV = 40;

// 到站特写机位：纹理密度就是按这个机位反推的，两者必须同步改
const SIGN_CAMERA_DISTANCE = 5.0;
const SIGN_CAMERA_FOV = 30;

// 轨道控制点（世界坐标）：从远端左侧进入，到近端右侧出画，构成一条横向贯通的弧
const TRACK_POINTS = [
  [-24, 1.2, -34],
  [-18, 1.6, -24],
  [-12, 2.1, -14],
  [-6.5, 2.5, -7],
  [-1.5, 2.7, -2.4],
  [3.5, 2.8, 0.6],
  [9, 2.7, 3.2],
  [15, 2.4, 6.2],
];

const STATION_MARGIN = 0.05; // 首尾留白（曲线参数）
const STATION_MIN_GAP = 0.08; // 相邻站台最小间距：再近两座门架就会叠在一起
const DECK_HALF = 0.95; // 路基半宽
const STATION_WIDEN = 1.3; // 站台处的局部加宽量
const DECK_THICKNESS = 0.42;
const RAIL_HALF = 0.62;
const TIE_GAP = 0.78;
const PIER_GAP = 7.4;
const GRASS_COUNT = 8000;

// ---------- 小工具 ----------

// 固定种子随机数：每次刷新构图一致，方便截图对比
function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 一簇草：5 片草叶绕中心散开，比单三角形更像草，实例化后仍然很便宜
 */
function createGrassTuft() {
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
 * 单片飘叶几何：沿 X 展开的折面双翼，中脉略低、两翼略高，
 * 几何中心在原点，翻滚时明暗会跟着变；双面材质保证背面可见。
 */
function createLeafGeometry() {
  // 叶片做得比写实略大（约 0.3m），否则远景里只剩几像素细线，看不出是落叶
  const L = 0.36;
  const W = 0.2;
  const A = [0, 0, 0];
  const B = [L, 0, 0];
  const C = [L * 0.45, -0.015, 0];
  const left = [L * 0.45, 0.01, -W / 2];
  const right = [L * 0.45, 0.01, W / 2];
  const triangles = [A, left, C, left, B, C, A, C, right, C, B, right];

  const positions = [];
  triangles.forEach((point) => positions.push(point[0] - L / 2, point[1] + 0.01, point[2]));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * 值噪声：低模地形需要一点无规律的起伏，纯正弦会显得像波浪布
 */
function hash2(x, y) {
  const value = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

function noise2(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return (a * (1 - ux) + b * ux) * (1 - uy) + (c * (1 - ux) + d * ux) * uy;
}

/**
 * 转成「硬边」几何：MeshToonMaterial 不支持 flatShading，
 * 想要低模的块面感只能拆成非索引几何再按面重算法线。
 */
function toFaceted(geometry) {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  flat.computeVertexNormals();
  geometry.dispose();
  return flat;
}

export class TimelineScene {
  constructor(container, options = {}) {
    this.container = container;
    this.onStats = options.onStats || null;
    this.reduced = prefersReducedMotion();
    this.random = createRandom(20261230);
    // 不用 THREE.Clock：r184 已标记弃用，自己记时间戳即可
    this.lastTime = 0;
    this.elapsed = 0;
    this.rafId = 0;
    this.fps = 0;
    this.fpsTimer = 0;
    this.fpsFrames = 0;
    this.disposed = false;

    this.width = Math.max(1, container.clientWidth);
    this.height = Math.max(1, container.clientHeight);

    this.initRenderer();
    this.initScene();
    this.initCamera();
    this.initLights();
    this.initSky();
    this.initCurve();
    this.buildViaduct();
    this.buildStations();
    this.buildTerrain();
    this.buildHills();
    this.buildFoliage();
    this.buildGrass();
    this.buildDust();
    this.buildLeaves();
    this.initPost();

    // 初始停在总览机位，文字层先挂到当前在职那一站
    this.applyPose(this.overviewPose, false);
    const initial =
      this.stations.find((station) => station.entry.id === 'work-2021') ?? this.stations[0];
    this.focusStation(initial.entry.id, { animate: false });

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);

    this.render();
  }

  // ---------- 初始化 ----------

  initRenderer() {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.setSize(this.width, this.height, false);
    // ACES 压高光；曝光略高于 1，让黄昏不显闷
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    // r180+ 已弃用 PCFSoftShadowMap，用 PCF + shadow.radius 得到柔边
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.container.appendChild(this.renderer.domElement);
  }

  initScene() {
    this.scene = new THREE.Scene();
    // 指数雾比线性雾更像空气：近处几乎无损，远处连续淡出
    this.fog = new THREE.FogExp2(new THREE.Color(palette.fog), 0.0045);
    this.scene.fog = this.fog;
  }

  initCamera() {
    this.camera = new THREE.PerspectiveCamera(CAMERA_FOV, this.width / this.height, 0.1, 420);
    this.camera.position.copy(CAMERA_POS);
    this.camera.lookAt(CAMERA_TARGET);
    // 记录当前注视点：运镜补间需要它，camera.lookAt 本身不保留目标
    this.lookTarget = CAMERA_TARGET.clone();
    this.motion = null;
    this.cameraMode = 'overview';
  }

  /**
   * 轨道曲线与站台布局
   *
   * Z 轴 = 时间：每段经历的起始日期线性映射到曲线参数 u。
   * 简历里有两段经历几乎同时开始（相隔两个月），纯时间映射会让两座门架叠在一起，
   * 所以再做一次「最小间距」修正：保持时间顺序，只把挤在一起的站台往后推。
   */
  initCurve() {
    const up = new THREE.Vector3(0, 1, 0);
    this.curve = new THREE.CatmullRomCurve3(
      TRACK_POINTS.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
      false,
      'catmullrom',
      0.35,
    );
    this.curveLength = this.curve.getLength();

    const span = timelineSpan;
    const total = Math.max(0.001, span.to - span.from);
    const layout = timelineAsc.map((entry, index) => ({
      entry,
      index,
      u:
        STATION_MARGIN +
        ((periodNumber(entry.start) - span.from) / total) * (1 - STATION_MARGIN * 2),
    }));

    for (let i = 1; i < layout.length; i += 1) {
      const minU = layout[i - 1].u + STATION_MIN_GAP;
      if (layout[i].u < minU) layout[i].u = minU;
    }

    // 末端回压：最后一站不能冲出曲线尾部
    const overflow = layout[layout.length - 1].u - (1 - STATION_MARGIN);
    if (overflow > 0) layout.forEach((item) => (item.u -= overflow));

    layout.forEach((item) => {
      item.point = this.curve.getPointAt(item.u);
      item.tangent = this.curve.getTangentAt(item.u).normalize();
      item.side = new THREE.Vector3().crossVectors(item.tangent, up).normalize();
      // 右手系：x = 侧向，y = 上，z = x × y（等于 -tangent）。
      // 之前用 (side, up, tangent) 其实是左手系，setFromRotationMatrix 会解出错误朝向。
      item.localUp = up.clone();
      item.forward = new THREE.Vector3().crossVectors(item.side, item.localUp).normalize();
    });

    this.stationLayout = layout;
    this.texelsPerUnit = computeTexelsPerUnit({
      distance: SIGN_CAMERA_DISTANCE,
      fov: SIGN_CAMERA_FOV,
      screenHeight: 900,
    });
    this.overviewPose = this.computeOverviewPose();

    // 地形着色与高度都要用到「离轨道多远」，先采样一份备用
    this.trackSamples = [];
    for (let i = 0; i <= 48; i += 1) this.trackSamples.push(this.curve.getPointAt(i / 48));
  }

  // 到轨道中心线的水平距离（采样近似，够地形用）
  distanceToTrack(x, z) {
    let nearest = Infinity;
    for (let i = 0; i < this.trackSamples.length; i += 1) {
      const sample = this.trackSamples[i];
      const dSq = (x - sample.x) ** 2 + (z - sample.z) ** 2;
      if (dSq < nearest) nearest = dSq;
    }
    return Math.sqrt(nearest);
  }

  // 总览机位：把整条轨道框进画面，并站在牌面正面一侧（否则总览看到的是牌背）
  computeOverviewPose() {
    const up = new THREE.Vector3(0, 1, 0);
    const box = new THREE.Box3();
    for (let i = 0; i <= 24; i += 1) box.expandByPoint(this.curve.getPointAt(i / 24));

    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const spread = Math.max(size.x, size.z);

    // 曲线中点的侧向与走向：沿侧向后退、沿走向偏一点，得到 3/4 视角
    const midTangent = this.curve.getTangentAt(0.5).normalize();
    const midSide = new THREE.Vector3().crossVectors(midTangent, up).normalize();
    const position = center
      .clone()
      .addScaledVector(midSide, spread * 1.05)
      .addScaledVector(midTangent, spread * 0.28)
      .addScaledVector(up, spread * 0.5);

    return { position, target: center.clone().addScaledVector(up, 1.2), fov: 42 };
  }

  initLights() {
    // 天光打底：上方冷、下方暖，暗部不会死黑
    this.hemiLight = new THREE.HemisphereLight(
      palette.skyLight,
      palette.groundBounce,
      HEMI_INTENSITY,
    );
    this.scene.add(this.hemiLight);

    // 主光：唯一投影光源
    this.sunLight = new THREE.DirectionalLight(palette.sunLight, SUN_INTENSITY);
    this.sunLight.position.copy(SUN_DIR).multiplyScalar(48);
    this.sunLight.target.position.copy(CAMERA_TARGET);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.radius = 3;
    this.sunLight.shadow.bias = -0.0008;
    this.sunLight.shadow.normalBias = 0.03;
    const shadowCamera = this.sunLight.shadow.camera;
    shadowCamera.left = -22;
    shadowCamera.right = 22;
    shadowCamera.top = 22;
    shadowCamera.bottom = -22;
    shadowCamera.near = 1;
    shadowCamera.far = 130;
    shadowCamera.updateProjectionMatrix();
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // 补光：不投影，只把背光面从死黑拉回可读亮度
    this.fillLight = new THREE.DirectionalLight(palette.skyLight, FILL_INTENSITY);
    this.fillLight.position.set(-14, 9, 18);
    this.scene.add(this.fillLight);
  }

  initSky() {
    this.sky = createSky(this.renderer, SUN_DIR);
    this.scene.add(this.sky.mesh);
    if (this.sky.envMap) {
      this.scene.environment = this.sky.envMap;
      this.scene.environmentIntensity = ENV_INTENSITY;
    }
  }

  // ---------- 路基与轨道 ----------

  // 站台处路基局部加宽：取各站台的最大值（而不是累加），平台鼓包才会各自独立
  halfWidthAt(u) {
    let extra = 0;
    this.stationLayout.forEach((station) => {
      const offset = (u - station.u) / 0.022;
      extra = Math.max(extra, STATION_WIDEN * Math.exp(-offset * offset));
    });
    return DECK_HALF + extra;
  }

  // 沿曲线放样一个带厚度的矩形截面：顶面、底面、两侧各一条带，法线由面片独立计算
  buildDeckGeometry(curve, segments) {
    const up = new THREE.Vector3(0, 1, 0);
    const positions = [];
    const indices = [];
    const frames = [];

    for (let i = 0; i <= segments; i += 1) {
      const u = i / segments;
      const point = curve.getPointAt(u);
      const tangent = curve.getTangentAt(u).normalize();
      const side = new THREE.Vector3().crossVectors(tangent, up).normalize();
      const localUp = new THREE.Vector3().crossVectors(side, tangent).normalize();
      const half = this.halfWidthAt(u);

      frames.push({
        topR: point.clone().addScaledVector(side, half),
        topL: point.clone().addScaledVector(side, -half),
        botR: point.clone().addScaledVector(side, half).addScaledVector(localUp, -DECK_THICKNESS),
        botL: point.clone().addScaledVector(side, -half).addScaledVector(localUp, -DECK_THICKNESS),
      });
    }

    const pushQuad = (a, b, c, d) => {
      const base = positions.length / 3;
      [a, b, c, d].forEach((vector) => positions.push(vector.x, vector.y, vector.z));
      indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    };

    for (let i = 0; i < segments; i += 1) {
      const cur = frames[i];
      const next = frames[i + 1];
      pushQuad(cur.topL, next.topL, next.topR, cur.topR);
      pushQuad(cur.topR, next.topR, next.botR, cur.botR);
      pushQuad(cur.botR, next.botR, next.botL, cur.botL);
      pushQuad(cur.botL, next.botL, next.topL, cur.topL);
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    return geometry;
  }

  buildViaduct() {
    const up = new THREE.Vector3(0, 1, 0);
    const curve = this.curve;
    const length = this.curveLength;

    // 石砌路基
    const deck = new THREE.Mesh(
      this.buildDeckGeometry(curve, 220),
      makeToon(palette.stone, { side: THREE.DoubleSide }),
    );
    deck.castShadow = true;
    deck.receiveShadow = true;
    this.scene.add(deck);

    // 枕木：实例化一次画完
    const tieCount = Math.max(2, Math.floor(length / TIE_GAP));
    const ties = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1.7, 0.14, 0.26),
      makeToon(palette.woodDark),
      tieCount,
    );
    const matrix = new THREE.Matrix4();
    const basis = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const unitScale = new THREE.Vector3(1, 1, 1);

    for (let i = 0; i < tieCount; i += 1) {
      const u = (i + 0.5) / tieCount;
      const point = curve.getPointAt(u);
      const tangent = curve.getTangentAt(u).normalize();
      const side = new THREE.Vector3().crossVectors(tangent, up).normalize();
      const localUp = new THREE.Vector3().crossVectors(side, tangent).normalize();
      basis.makeBasis(side, localUp, tangent);
      quaternion.setFromRotationMatrix(basis);
      matrix.compose(point.clone().addScaledVector(localUp, 0.06), quaternion, unitScale);
      ties.setMatrixAt(i, matrix);
    }
    ties.instanceMatrix.needsUpdate = true;
    ties.castShadow = true;
    ties.receiveShadow = true;
    this.scene.add(ties);

    // 铜轨：两条偏移曲线各放一根管，低径向段数就够，卡通风格不需要高模
    const railMaterial = makeMetal(palette.copper, { roughness: 0.24, envMapIntensity: 1.4 });
    [-1, 1].forEach((direction) => {
      const railPoints = [];
      for (let i = 0; i <= 200; i += 1) {
        const u = i / 200;
        const point = curve.getPointAt(u);
        const tangent = curve.getTangentAt(u).normalize();
        const side = new THREE.Vector3().crossVectors(tangent, up).normalize();
        const localUp = new THREE.Vector3().crossVectors(side, tangent).normalize();
        railPoints.push(
          point
            .clone()
            .addScaledVector(side, RAIL_HALF * direction)
            .addScaledVector(localUp, 0.19),
        );
      }
      const rail = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPoints), 240, 0.085, 6, false),
        railMaterial,
      );
      rail.castShadow = true;
      this.scene.add(rail);
    });

    // 石墩：让高架落地，否则整条轨道会像漂在空中
    const pierMaterial = makeToon(palette.stoneDark);
    for (let distance = 3; distance < length - 3; distance += PIER_GAP) {
      const point = curve.getPointAt(distance / length);
      const tangent = curve.getTangentAt(distance / length).normalize();
      const bottom = point.y - DECK_THICKNESS;
      const ground = this.terrainHeight(point.x, point.z);
      const height = Math.max(0.9, bottom - ground + 0.4);

      const pier = new THREE.Mesh(
        toFaceted(new THREE.CylinderGeometry(0.3, 0.44, height, 6)),
        pierMaterial,
      );
      pier.position.set(point.x, bottom - height / 2, point.z);
      pier.castShadow = true;
      pier.receiveShadow = true;
      this.scene.add(pier);

      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.16, 0.62), pierMaterial);
      cap.position.set(point.x, bottom + 0.02, point.z);
      cap.rotation.y = Math.atan2(tangent.x, tangent.z);
      cap.castShadow = true;
      this.scene.add(cap);
    }

    this.buildRailing(curve);
  }

  // 远侧护栏：只做远端一小段，避免横杆把画面一刀切开，也把站台前方留空
  buildRailing(curve) {
    const up = new THREE.Vector3(0, 1, 0);
    const postMaterial = makeToon(palette.woodDark);
    const postGeometry = new THREE.BoxGeometry(0.08, 0.72, 0.08);
    const basis = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const unitScale = new THREE.Vector3(1, 1, 1);
    const matrices = [];
    const railPoints = [];

    for (let u = 0.03; u <= 0.4; u += 0.03) {
      const point = curve.getPointAt(u);
      const tangent = curve.getTangentAt(u).normalize();
      const side = new THREE.Vector3().crossVectors(tangent, up).normalize();
      const localUp = new THREE.Vector3().crossVectors(side, tangent).normalize();
      const edge = point
        .clone()
        .addScaledVector(side, -(this.halfWidthAt(u) - 0.12))
        .addScaledVector(localUp, 0.36);

      basis.makeBasis(side, localUp, tangent);
      quaternion.setFromRotationMatrix(basis);
      matrices.push(new THREE.Matrix4().compose(edge, quaternion, unitScale));
      railPoints.push(edge.clone().addScaledVector(localUp, 0.36));
    }

    if (!matrices.length) return;

    const posts = new THREE.InstancedMesh(postGeometry, postMaterial, matrices.length);
    matrices.forEach((matrix, index) => posts.setMatrixAt(index, matrix));
    posts.instanceMatrix.needsUpdate = true;
    posts.castShadow = true;
    this.scene.add(posts);

    const handrail = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPoints), 80, 0.028, 5, false),
      postMaterial,
    );
    handrail.castShadow = true;
    this.scene.add(handrail);
  }

  // ---------- 站台（主线） ----------

  /**
   * 沿主线生成全部站台
   *
   * 每站几何一致（悬臂门架 + 站台板 + 铜边信息牌），
   * 但文字层只维护一份、挂到当前站：8 站各烘一份图集与正文纹理会白吃十几 MB 显存，
   * 而远景本来就读不到正文。
   */
  buildStations() {
    const wood = makeToon(palette.wood);
    const woodDark = makeToon(palette.woodDark);
    const plank = makeToon(palette.plank);
    const stone = makeToon(palette.stoneDark);
    const copper = makeMetal(palette.copper, { roughness: 0.44 });
    const panelMaterial = makeToon(palette.panel);
    const glow = makeGlow(palette.accent, 2.6);

    this.stations = this.stationLayout.map((layout) => {
      const group = new THREE.Group();
      group.position.copy(layout.point);
      // 局部坐标：x = 轨道侧向（指向站台），y = 上，z = forward（右手系）
      group.quaternion.setFromRotationMatrix(
        new THREE.Matrix4().makeBasis(layout.side, layout.localUp, layout.forward),
      );
      this.scene.add(group);

      const add = (geometry, material, [x, y, z], options = {}) => {
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.set(x, y, z);
        mesh.castShadow = options.cast !== false;
        mesh.receiveShadow = options.receive === true;
        if (options.rotation) mesh.rotation.set(...options.rotation);
        group.add(mesh);
        return mesh;
      };

      // 站台板：加宽加长，临轨一侧压一条深色包边，边缘再加两道端头压条
      add(new RoundedBoxGeometry(1.72, 0.26, 3.9, 2, 0.05), plank, [1.3, 0.06, 0], {
        receive: true,
      });
      add(new THREE.BoxGeometry(0.07, 0.13, 3.9), woodDark, [0.45, 0.05, 0], { cast: false });
      [-1.95, 1.95].forEach((z) => {
        add(new THREE.BoxGeometry(1.72, 0.06, 0.1), woodDark, [1.3, 0.06, z], { cast: false });
      });

      // 门架：石质柱脚 + 木立柱 + 铜箍 + 悬臂横梁（立柱在远侧，牌面前方无遮挡）
      add(new RoundedBoxGeometry(0.62, 0.3, 0.62, 2, 0.05), stone, [-1.5, 0.15, 0], {
        receive: true,
      });
      add(new THREE.CylinderGeometry(0.15, 0.19, 3.3, 8), woodDark, [-1.5, 1.95, 0]);
      add(new THREE.CylinderGeometry(0.2, 0.2, 0.1, 8), copper, [-1.5, 3.5, 0], { cast: false });
      add(new RoundedBoxGeometry(4.0, 0.26, 0.3, 2, 0.06), woodDark, [0.3, 3.2, 0]);
      // 横梁两端铜质包头，远看能把横梁的端点交代清楚
      [-1.64, 2.24].forEach((x) => {
        add(new THREE.BoxGeometry(0.14, 0.3, 0.34), copper, [x, 3.2, 0], { cast: false });
      });

      // 斜撑：从立柱上段回拉到横梁，藏在牌面背后
      const braceFrom = new THREE.Vector3(-1.5, 2.3, 0);
      const braceTo = new THREE.Vector3(-0.5, 3.07, 0);
      const braceDir = braceTo.clone().sub(braceFrom);
      const brace = add(
        new THREE.CylinderGeometry(0.055, 0.055, braceDir.length(), 6),
        woodDark,
        [(braceFrom.x + braceTo.x) / 2, (braceFrom.y + braceTo.y) / 2, 0],
      );
      brace.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), braceDir.normalize());

      // 信息牌：铜边 + 深色牌面，文字层稍后挂上来
      add(new RoundedBoxGeometry(0.08, 0.98, 2.24, 2, 0.03), copper, [0, 2.46, 0]);
      add(new RoundedBoxGeometry(0.12, 0.86, 2.1, 2, 0.02), panelMaterial, [0.03, 2.46, 0]);
      // 牌顶铜压条：给牌面一个明确的收头
      add(new THREE.BoxGeometry(0.12, 0.05, 2.3), copper, [0.01, 2.97, 0], { cast: false });
      [-0.8, 0.8].forEach((z) => {
        add(new THREE.CylinderGeometry(0.018, 0.018, 0.16, 6), copper, [0, 2.98, z], {
          cast: false,
        });
      });

      // 灯笼只挂远处立柱，避免近景挡字
      add(new THREE.CylinderGeometry(0.13, 0.13, 0.07, 8), copper, [-1.5, 2.9, 0], {
        cast: false,
      });
      add(new THREE.SphereGeometry(0.12, 10, 8), glow, [-1.5, 2.78, 0], { cast: false });

      // 每隔几站补一点道具，避免 8 座站台完全一个样
      if (layout.index % 3 === 0) {
        add(new RoundedBoxGeometry(0.9, 0.1, 0.34, 2, 0.03), wood, [1.6, 0.58, -1.2]);
        [
          [1.28, -1.08],
          [1.92, -1.08],
          [1.28, -1.32],
          [1.92, -1.32],
        ].forEach(([x, z]) => add(new THREE.BoxGeometry(0.07, 0.3, 0.07), woodDark, [x, 0.38, z]));
        add(new RoundedBoxGeometry(0.42, 0.42, 0.42, 2, 0.04), woodDark, [1.72, 0.44, 1.1]);
      }

      return { ...layout, group };
    });

    // 非当前站的廉价标签：全部站共用一张只含数字的小图集
    this.labelAtlas = createLabelAtlas(this.stations.map((station) => station.entry));
    this.stations.forEach((station) => {
      const label = createMiniLabel({
        entry: station.entry,
        index: station.index,
        atlas: this.labelAtlas,
      });
      label.position.set(0.1, 2.46, 0);
      label.rotation.y = Math.PI / 2;
      station.group.add(label);
      station.label = label;
    });

    // 文字层：单实例，跟着当前站台走
    this.board = createStationBoard({
      width: 1.9,
      height: 0.86,
      texelsPerUnit: this.texelsPerUnit,
    });
    this.board.group.position.set(0.1, 2.46, 0);
    this.board.group.rotation.y = Math.PI / 2;
  }

  // 把唯一的信息牌文字层挪到指定站台，并换内容
  attachBoard(index) {
    const station = this.stations[index];
    if (!station) return;
    // 当前站显示完整信息牌，把它的廉价标签让出来；上一站的标签重新显示
    if (this.activeIndex != null) {
      const previous = this.stations[this.activeIndex];
      if (previous?.label) previous.label.visible = true;
    }
    station.label.visible = false;
    this.board.group.removeFromParent();
    station.group.add(this.board.group);
    this.board.setData(station.entry, station.index);
    this.activeIndex = index;
    this.currentStationId = station.entry.id;
    this.currentU = station.u;
  }

  /**
   * 到站机位：站在站台一侧、略偏轨道方向看牌面
   * 「停靠」与「沿轨飞行」共用这个函数，保证运镜首尾一致。
   */
  dockPose(u) {
    const point = this.curve.getPointAt(u);
    const tangent = this.curve.getTangentAt(u).normalize();
    const side = new THREE.Vector3()
      .crossVectors(tangent, new THREE.Vector3(0, 1, 0))
      .normalize();
    // 站台的局部 +y 就是世界 up，牌心在 local (0.1, 2.46, 0)
    const localUp = new THREE.Vector3(0, 1, 0);

    // 窄面板（竖长画幅）水平视野会变窄，按宽高比把机位适当后退，保证牌面完整入画
    const aspect = this.camera?.aspect || 1.6;
    const fit = THREE.MathUtils.clamp(1.3 / aspect, 1, 1.55);
    const distance = SIGN_CAMERA_DISTANCE * fit;

    const position = point
      .clone()
      .addScaledVector(side, distance)
      .addScaledVector(tangent, 1.0)
      .addScaledVector(localUp, 2.5);
    const target = point.clone().addScaledVector(side, 0.1).addScaledVector(localUp, 2.42);
    return { position, target, fov: SIGN_CAMERA_FOV };
  }

  // ---------- 地形 ----------

  /**
   * 地形高度
   *
   * 三层叠加：
   * 1. 大尺度缓坡（低频正弦）：决定整体地势走向；
   * 2. 一条横穿线路的干冲沟：给「高架跨谷」一个成立的理由，也让桥墩有高矮变化；
   * 3. 值噪声细节：打散正弦的规律感，低模块面才不会像波浪布。
   * 最后沿轨道走廊整体下沉一点，保证路基下方始终有空间、桥墩露得出来。
   */
  terrainHeight(x, z) {
    const base =
      Math.sin(x * 0.055) * 1.7 +
      Math.cos(z * 0.048 + 1.2) * 1.5 +
      Math.sin((x + z) * 0.03) * 1.1;

    // 干冲沟：横向位置随 z 摆动，避免一条笔直的沟
    const creekX = -8.5 + Math.sin(z * 0.075) * 5.5;
    const creek = Math.exp(-(((x - creekX) / 3.8) ** 2)) * -3.9;

    const ripple = noise2(x * 0.3, z * 0.3) * 0.45 + noise2(x * 0.85, z * 0.85) * 0.15;

    let height = base + creek + ripple - 1.1;

    // 轨道走廊轻微下切：离得越近下沉越多，站台一带能露出桥墩与路基厚度
    const corridor = THREE.MathUtils.clamp(1 - this.distanceToTrack(x, z) / 14, 0, 1);
    height -= corridor * 0.8;

    return Math.max(-4.4, height);
  }

  buildTerrain() {
    // 分段数提高 + 面法线 = 低模块面感；240m 上约 1.9m 一个面片
    const source = new THREE.PlaneGeometry(240, 240, 128, 128);
    source.rotateX(-Math.PI / 2);

    const position = source.attributes.position;
    const colors = new Float32Array(position.count * 3);
    const grassColor = new THREE.Color(palette.grass);
    const darkColor = new THREE.Color(palette.grassDark);
    const dirtColor = new THREE.Color(palette.dirt);
    const stoneColor = new THREE.Color(palette.stoneDark);

    for (let i = 0; i < position.count; i += 1) {
      const x = position.getX(i);
      const z = position.getZ(i);
      const height = this.terrainHeight(x, z);
      position.setY(i, height);

      const distance = this.distanceToTrack(x, z);
      // 轨道 4.5m 内是踩秃的土带
      const worn = THREE.MathUtils.clamp(1 - distance / 4.5, 0, 1);
      // 坡面用高差近似判断：陡处露土，平坦处留草
      const slope = Math.abs(this.terrainHeight(x + 1.2, z) - height);
      const steep = THREE.MathUtils.clamp(slope / 0.55, 0, 1);
      // 沟底铺石：低洼且靠近沟心
      const creekBed = THREE.MathUtils.clamp((-height - 2.2) / 1.6, 0, 1);

      const patch = noise2(x * 0.16, z * 0.16);
      const color = grassColor
        .clone()
        .lerp(darkColor, patch * 0.45)
        .lerp(dirtColor, Math.max(worn * 0.75, steep * 0.6))
        .lerp(stoneColor, creekBed * 0.7);
      color.toArray(colors, i * 3);
    }

    source.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    source.computeVertexNormals();

    // 拆成非索引几何按面重算法线，得到低模块面
    const geometry = toFaceted(source);

    const ground = new THREE.Mesh(geometry, makeToon('#ffffff', { vertexColors: true }));
    ground.receiveShadow = true;
    this.scene.add(ground);
  }

  /**
   * 生成一圈连续山脊
   *
   * 做法：沿圆周把「山脊线」定义成一个连续函数——基准高度 + 若干高斯峰叠加，
   * 再分别连到内圈底与外圈底，形成一条有厚度、有明暗的环形山带。
   * 相比一堆独立圆锥，连续山脊才有真实的谷线与天际线起伏。
   */
  buildRidgeGeometry({ radius, baseHeight, peakHeight, segments, peaks, seed }) {
    const rand = createRandom(seed * 7919);

    // 峰值：角度 + 宽度 + 相对高度。宽度要窄，山脊才会有正常的陡缓比
    const mountain = Array.from({ length: peaks }, () => ({
      angle: rand() * Math.PI * 2,
      width: 0.06 + rand() * 0.13,
      height: 0.55 + rand() * 0.45,
    }));

    const crestAt = (angle) => {
      let sum = 0.12;
      mountain.forEach((peak) => {
        let delta = Math.abs(angle - peak.angle) % (Math.PI * 2);
        if (delta > Math.PI) delta = Math.PI * 2 - delta;
        sum += peak.height * Math.exp(-((delta / peak.width) ** 2));
      });
      // 软饱和：峰叠加时平缓收顶，避免出现一刀切平的台地
      const shaped = sum / (1 + sum * 0.8);
      return baseHeight + shaped * peakHeight;
    };

    // 半径也轻微摆动，山脊才不是一条完美的圆
    const radiusAt = (angle) =>
      radius * (0.94 + noise2(Math.cos(angle) * 2.4, Math.sin(angle) * 2.4) * 0.14);

    // 内圈底必须退到相机之外，否则近处的山脊会变成贴着镜头的巨墙
    const innerRadius = radius * 0.78;
    const outerRadius = radius * 1.3;
    const positions = [];

    const push = (angle, r, y) => {
      positions.push(Math.cos(angle) * r, y, Math.sin(angle) * r);
    };

    for (let i = 0; i < segments; i += 1) {
      const a0 = (i / segments) * Math.PI * 2;
      const a1 = ((i + 1) / segments) * Math.PI * 2;
      const r0 = radiusAt(a0);
      const r1 = radiusAt(a1);
      const h0 = crestAt(a0);
      const h1 = crestAt(a1);

      // 内坡：内侧底 → 山脊
      push(a0, innerRadius, baseHeight);
      push(a1, innerRadius, baseHeight);
      push(a1, r1, h1);
      push(a0, innerRadius, baseHeight);
      push(a1, r1, h1);
      push(a0, r0, h0);

      // 外坡：山脊 → 外侧底
      push(a0, r0, h0);
      push(a1, r1, h1);
      push(a1, outerRadius, baseHeight);
      push(a0, r0, h0);
      push(a1, outerRadius, baseHeight);
      push(a0, outerRadius, baseHeight);
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.computeVertexNormals();
    return geometry;
  }

  buildHills() {
    // 三层山脊：近圈最高最深、远圈更低更淡，靠色相而不只靠雾拉开纵深
    const ridges = [
      { radius: 118, baseHeight: -6, peakHeight: 17, segments: 150, peaks: 9, seed: 3, color: palette.hillDark },
      { radius: 162, baseHeight: -6, peakHeight: 25, segments: 132, peaks: 7, seed: 7, color: palette.hill },
      { radius: 212, baseHeight: -6, peakHeight: 34, segments: 116, peaks: 6, seed: 11, color: palette.hillFar },
    ];

    ridges.forEach((ridge) => {
      const mesh = new THREE.Mesh(
        this.buildRidgeGeometry(ridge),
        // 双面：山脊从内侧看是背面，双面材质才会自动翻转法线把里面照亮
        makeToon(ridge.color, { side: THREE.DoubleSide }),
      );
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      this.scene.add(mesh);
    });
  }

  /**
   * 找一个合适的植被落点
   * 统一处理三个约束：不贴轨道、不落沟底、按噪声成片（grove 越大越稀疏）。
   */
  pickSpot({ minR, maxR, minTrack = 6, minHeight = -2.2, grove = 0 }) {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const angle = this.random() * Math.PI * 2;
      const radius = minR + this.random() * (maxR - minR);
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius - 6;

      if (this.distanceToTrack(x, z) < minTrack) continue;
      const height = this.terrainHeight(x, z);
      if (height < minHeight) continue;
      if (grove && noise2(x * 0.075, z * 0.075) < grove) continue;

      return { x, z, height };
    }
    return null;
  }

  /**
   * 植被：四层叠出来
   * 1. 乔木：针叶（双锥冠）与阔叶（多面体冠）两型，按噪声成片生长；
   * 2. 灌木：低矮多面体，铺在树间与坡脚；
   * 3. 树桩与倒木：给近景一点破形的横向线条，避免全是立着的绿棒棒；
   * 4. 石块：坡面散石 + 沟底卵石。
   * 全部按「形状 × 颜色」分桶实例化，几十株植被也只占十几个 draw call。
   */
  buildFoliage() {
    const trunkMaterial = makeToon(palette.woodDark);
    const rockMaterial = makeToon(palette.stoneDark);
    // 树干的摆动幅度很小（顶部约 3cm），只给活着的树用，树桩与倒木保持静止
    const treeTrunkMaterial = makeSwayingToon(palette.woodDark, {
      base: -0.95,
      span: 1.9,
      amplitude: 0.1,
      speed: 0.8,
    });

    // 每种树冠/灌木的几何高度不同，风摆参数要跟着几何体走
    const leafColors = [palette.leaf, palette.leafDark, palette.leafLight];
    const coniferMaterials = leafColors.map((color) =>
      makeSwayingToon(color, { base: -1.25, span: 2.5, amplitude: 0.78, speed: 0.85 }),
    );
    const coniferTopMaterials = leafColors.map((color) =>
      makeSwayingToon(color, { base: -0.85, span: 1.7, amplitude: 0.88, speed: 0.9 }),
    );
    const broadleafMaterials = leafColors.map((color) =>
      makeSwayingToon(color, { base: -1.15, span: 2.3, amplitude: 0.68, speed: 0.8 }),
    );
    const bushMaterials = leafColors.map((color) =>
      makeSwayingToon(color, { base: -0.5, span: 1.0, amplitude: 0.4, speed: 1.15 }),
    );

    const trunkGeometry = toFaceted(new THREE.CylinderGeometry(0.13, 0.22, 1.9, 5));
    const coniferGeometry = toFaceted(new THREE.ConeGeometry(1.25, 2.5, 6));
    const coniferTopGeometry = toFaceted(new THREE.ConeGeometry(0.8, 1.7, 6));
    const broadleafGeometry = toFaceted(new THREE.IcosahedronGeometry(1.15, 0));
    const bushGeometry = toFaceted(new THREE.DodecahedronGeometry(0.5, 0));
    const rockGeometry = toFaceted(new THREE.DodecahedronGeometry(0.55, 0));
    const logGeometry = toFaceted(new THREE.CylinderGeometry(0.16, 0.19, 2.2, 6));
    const stumpGeometry = toFaceted(new THREE.CylinderGeometry(0.2, 0.24, 0.55, 6));

    // 分桶收集实例矩阵：同一形状 + 同一材质合并成一个 InstancedMesh
    const groups = new Map();
    const add = (key, geometry, material, matrix) => {
      if (!groups.has(key)) groups.set(key, { geometry, material, matrices: [] });
      groups.get(key).matrices.push(matrix);
    };

    const dummy = new THREE.Object3D();

    const upright = (x, y, z, scale, rotY = 0) => {
      dummy.rotation.set(0, rotY, 0);
      dummy.position.set(x, y, z);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      return dummy.matrix.clone();
    };

    const lying = (x, y, z, scale, yaw, tilt = 0) => {
      dummy.rotation.set(tilt, yaw, Math.PI / 2);
      dummy.position.set(x, y, z);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      return dummy.matrix.clone();
    };

    // 石块/灌木用不规则朝向，但倾斜限制在 ±0.3 rad，避免看着像悬空
    const irregular = (x, y, z, sx, sy, sz) => {
      dummy.rotation.set(
        (this.random() - 0.5) * 0.6,
        this.random() * Math.PI,
        (this.random() - 0.5) * 0.6,
      );
      dummy.position.set(x, y, z);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      return dummy.matrix.clone();
    };

    // —— 乔木
    for (let i = 0; i < 34; i += 1) {
      const spot = this.pickSpot({ minR: 9, maxR: 44, minTrack: 7, minHeight: -2.0, grove: 0.46 });
      if (!spot) continue;

      const { x, z, height } = spot;
      const scale = 0.75 + this.random() * 0.75;
      const rotY = this.random() * Math.PI * 2;
      const colorIndex = i % 3;

      add(
        'trunk',
        trunkGeometry,
        treeTrunkMaterial,
        upright(x, height + 0.95 * scale, z, scale, rotY),
      );

      if (this.random() < 0.62) {
        add(
          `conifer-${colorIndex}`,
          coniferGeometry,
          coniferMaterials[colorIndex],
          upright(x, height + 2.35 * scale, z, scale, rotY),
        );
        add(
          `coniferTop-${colorIndex}`,
          coniferTopGeometry,
          coniferTopMaterials[colorIndex],
          upright(x, height + 3.4 * scale, z, scale * 0.9, rotY + 0.5),
        );
      } else {
        add(
          `broadleaf-${colorIndex}`,
          broadleafGeometry,
          broadleafMaterials[colorIndex],
          upright(x, height + 1.95 * scale, z, scale * 1.05, rotY),
        );
      }
    }

    // —— 灌木：贴着坡脚与树间，矮而密
    for (let i = 0; i < 46; i += 1) {
      const spot = this.pickSpot({ minR: 7, maxR: 40, minTrack: 4.5, minHeight: -2.6, grove: 0.3 });
      if (!spot) continue;

      const { x, z, height } = spot;
      const scale = 0.8 + this.random() * 0.85;
      const colorIndex = i % 2;
      add(
        `bush-${colorIndex}`,
        bushGeometry,
        bushMaterials[colorIndex === 0 ? 1 : 2],
        irregular(x, height + 0.38 * scale, z, scale * 1.25, scale * 0.95, scale),
      );
    }

    // —— 树桩与倒木
    for (let i = 0; i < 6; i += 1) {
      const spot = this.pickSpot({ minR: 8, maxR: 30, minTrack: 5, minHeight: -2.0 });
      if (!spot) continue;
      add(
        'stump',
        stumpGeometry,
        trunkMaterial,
        upright(spot.x, spot.height + 0.26, spot.z, 0.9 + this.random() * 0.5, this.random() * Math.PI),
      );
    }

    for (let i = 0; i < 4; i += 1) {
      const spot = this.pickSpot({ minR: 9, maxR: 30, minTrack: 5.5, minHeight: -2.0 });
      if (!spot) continue;
      add(
        'log',
        logGeometry,
        trunkMaterial,
        lying(spot.x, spot.height + 0.2, spot.z, 0.9 + this.random() * 0.5, this.random() * Math.PI),
      );
    }

    // —— 散石与沟底卵石
    for (let i = 0; i < 10; i += 1) {
      const spot = this.pickSpot({ minR: 8, maxR: 34, minTrack: 4, minHeight: -3.4 });
      if (!spot) continue;
      const scale = 0.6 + this.random() * 0.8;
      add(
        'rock',
        rockGeometry,
        rockMaterial,
        irregular(spot.x, spot.height + 0.02, spot.z, scale, scale * (0.55 + this.random() * 0.5), scale * 0.9),
      );
    }

    for (let i = 0; i < 9; i += 1) {
      const z = -26 + this.random() * 42;
      const creekX = -8.5 + Math.sin(z * 0.075) * 5.5;
      const x = creekX + (this.random() * 2 - 1) * 2.4;
      const scale = 0.8 + this.random() * 1.1;
      add(
        'rock',
        rockGeometry,
        rockMaterial,
        irregular(x, this.terrainHeight(x, z) + 0.04, z, scale, scale * 0.6, scale * 0.9),
      );
    }

    groups.forEach(({ geometry, material, matrices }) => {
      const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
      matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
    });
  }

  buildGrass() {
    const tuft = createGrassTuft();

    // 三档绿色分批实例化：比逐实例上色便宜，也足够打散「一块绿布」的观感
    const batches = [
      { count: Math.round(GRASS_COUNT * 0.45), color: palette.grass },
      { count: Math.round(GRASS_COUNT * 0.33), color: palette.grassDark },
      { count: Math.round(GRASS_COUNT * 0.22), color: palette.grassLight },
    ];
    const dummy = new THREE.Object3D();

    batches.forEach(({ count, color }) => {
      const mesh = new THREE.InstancedMesh(tuft, makeGrass(color), count);
      for (let i = 0; i < count; i += 1) {
        // 靠近轨道的草更密：一半在近景带，一半铺开
        const nearBand = i % 2 === 0;
        const x = (this.random() * 2 - 1) * (nearBand ? 16 : 34);
        const z = (this.random() * 2 - 1) * (nearBand ? 12 : 22);
        const height = this.terrainHeight(x, z);
        dummy.position.set(x, height - 0.02, z);
        dummy.rotation.set(0, this.random() * Math.PI * 2, 0);
        // 沟底与陡坡草稀，看上去更像干河床
        const dry = height < -2.4 ? 0.4 : 1;
        const scale = (0.7 + this.random() * 0.8) * dry;
        dummy.scale.set(scale, (0.8 + this.random() * 0.6) * dry, scale);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
      this.scene.add(mesh);
    });
  }

  buildDust() {
    // 漂浮尘埃：极少量、低透明度，只负责给空气一点体积感
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 32;
    const ctx = canvas.getContext('2d');
    const gradient = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    gradient.addColorStop(0, 'rgba(255, 238, 214, 0.9)');
    gradient.addColorStop(1, 'rgba(255, 238, 214, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 32, 32);

    const texture = new THREE.CanvasTexture(canvas);
    const positions = new Float32Array(180 * 3);
    for (let i = 0; i < 180; i += 1) {
      positions[i * 3] = (this.random() * 2 - 1) * 22;
      positions[i * 3 + 1] = 0.6 + this.random() * 5.5;
      positions[i * 3 + 2] = (this.random() * 2 - 1) * 22;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    this.dust = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({
        size: 0.12,
        map: texture,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        color: palette.sunGlow,
        sizeAttenuation: true,
      }),
    );
    this.scene.add(this.dust);
  }

  /**
   * 飘叶：被阵风卷起的落叶
   *
   * 与草木摆动（顶点着色器）相互独立，纯 CPU 驱动：
   * 每片叶子有 休眠 → 空中 → 落地 三态；休眠时隐在草地里等阵风，
   * 阵风（sampleWindGust，与草木同公式）到位才被卷起，沿风向飞出并翻滚，
   * 落地停留片刻后缩小消失、重新休眠。
   * 200 片按三种叶色分 3 个 InstancedMesh，每帧只更新实例矩阵。
   */
  buildLeaves() {
    const LEAF_COUNT = 200;
    // 叶色偏暖（赭黄 / 铜橙 / 强调红），在绿色草地与土坡上才跳得出来
    const LEAF_COLORS = [palette.leafLight, palette.copper, palette.accent];
    const geometry = createLeafGeometry();

    // 飘叶活动范围：覆盖总览视角能看到的大片草地（比初始机位视野大一圈），
    // 风向朝 +x +z，起点偏上风侧，吹出去后仍落在画面内
    const area = { minX: -22, maxX: 14, minZ: -26, maxZ: 6 };
    const randomX = () => area.minX + this.random() * (area.maxX - area.minX);
    const randomZ = () => area.minZ + this.random() * (area.maxZ - area.minZ);
    this.randomLeafXZ = () => [randomX(), randomZ()];

    this.leaves = [];
    this.leafMeshes = [];
    this.leafDummy = new THREE.Object3D();
    const perBucket = Math.ceil(LEAF_COUNT / LEAF_COLORS.length);

    LEAF_COLORS.forEach((color, bucket) => {
      const count = Math.min(perBucket, LEAF_COUNT - bucket * perBucket);
      const material = makeToon(color, { side: THREE.DoubleSide });
      const mesh = new THREE.InstancedMesh(geometry, material, count);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      // 实例矩阵每帧变化，包围球会失效，直接关闭视锥裁剪
      mesh.frustumCulled = false;
      // 先全部缩成 0，休眠叶不显示
      const zero = new THREE.Matrix4().makeScale(0, 0, 0);
      for (let i = 0; i < count; i += 1) mesh.setMatrixAt(i, zero);
      this.scene.add(mesh);
      this.leafMeshes.push(mesh);

      for (let i = 0; i < count; i += 1) {
        this.leaves.push({
          mesh,
          index: i,
          state: 0, // 0 休眠 / 1 空中 / 2 落地
          x: 0,
          y: 0,
          z: 0,
          vx: 0,
          vy: 0,
          vz: 0,
          rx: 0,
          ry: 0,
          rz: 0,
          spinX: 0,
          spinY: 0,
          spinZ: 0,
          phase: 0,
          scale: 1,
          timer: 0,
          homeX: randomX(),
          homeZ: randomZ(),
        });
      }
    });

    // 预热：先让前 70 片叶子在空中，首帧就有内容而不是等第一阵风
    for (let i = 0; i < 70; i += 1) {
      const leaf = this.leaves[i];
      this.spawnLeaf(leaf);
      leaf.y = this.terrainHeight(leaf.x, leaf.z) + 0.4 + this.random() * 2.4;
    }
    // 立刻写一遍实例矩阵，首帧就能看到预热的叶子
    this.updateLeaves(0);
  }

  // 让一片休眠叶从随机落点起飞
  spawnLeaf(leaf) {
    const dir = windUniforms.direction.value;
    const [x, z] = this.randomLeafXZ();
    leaf.x = x;
    leaf.z = z;
    leaf.y = this.terrainHeight(x, z) + 0.08;
    const speed = 1.6 + this.random() * 1.8;
    leaf.vx = dir.x * speed;
    leaf.vz = dir.y * speed;
    leaf.vy = 0.9 + this.random() * 1.2;
    leaf.rx = this.random() * Math.PI * 2;
    leaf.ry = this.random() * Math.PI * 2;
    leaf.rz = this.random() * Math.PI * 2;
    leaf.spinX = (this.random() - 0.5) * 11;
    leaf.spinY = (this.random() - 0.5) * 8;
    leaf.spinZ = (this.random() - 0.5) * 11;
    leaf.phase = this.random() * Math.PI * 2;
    leaf.scale = 0.9 + this.random() * 0.7;
    leaf.state = 1;
    leaf.timer = 0;
  }

  // 每帧推进飘叶状态机；reduced-motion 下不调用，画面保持静止
  updateLeaves(delta) {
    const dir = windUniforms.direction.value;
    const strength = windUniforms.strength.value;
    const dummy = this.leafDummy;

    for (let i = 0; i < this.leaves.length; i += 1) {
      const leaf = this.leaves[i];

      if (leaf.state === 0) {
        // 休眠：阵风经过它的「老家」才起飞，起风成片而不是零散乱飞
        if (sampleWindGust(leaf.homeX, leaf.homeZ) > 0.9 && this.random() < delta * 2.4) {
          this.spawnLeaf(leaf);
        }
      } else if (leaf.state === 1) {
        // 空中：向风向目标速度靠拢 + 阵风升力 + 侧向飘摆 + 翻滚
        const gust = sampleWindGust(leaf.x, leaf.z);
        const target = (1.9 + gust * 1.6) * strength;
        const k = 1 - Math.exp(-delta * 1.8);
        leaf.vx += (dir.x * target - leaf.vx) * k;
        leaf.vz += (dir.y * target - leaf.vz) * k;
        leaf.vy += (-1.5 + gust * 0.9) * delta;
        leaf.vy -= leaf.vy * 0.35 * delta;

        const flutter = Math.sin(this.elapsed * 3.1 + leaf.phase) * 0.55 * delta;
        leaf.vx += -dir.y * flutter;
        leaf.vz += dir.x * flutter;

        leaf.x += leaf.vx * delta;
        leaf.y += leaf.vy * delta;
        leaf.z += leaf.vz * delta;
        leaf.rx += leaf.spinX * delta;
        leaf.ry += leaf.spinY * delta;
        leaf.rz += leaf.spinZ * delta;

        const ground = this.terrainHeight(leaf.x, leaf.z) + 0.03;
        if (leaf.y <= ground) {
          leaf.y = ground;
          leaf.vx = 0;
          leaf.vy = 0;
          leaf.vz = 0;
          // 落地后侧躺，停留一会儿再缩掉
          leaf.rx = (this.random() - 0.5) * 0.4;
          leaf.rz = (this.random() - 0.5) * 0.4;
          leaf.state = 2;
          leaf.timer = 0.6 + this.random() * 1.0;
        }
      } else {
        // 落地：先停留，再缩小消失，重新选一个老家等下一阵风
        leaf.timer -= delta;
        if (leaf.timer <= 0) {
          leaf.scale -= delta * 2.2;
          if (leaf.scale <= 0.05) {
            leaf.scale = 0;
            leaf.state = 0;
            [leaf.homeX, leaf.homeZ] = this.randomLeafXZ();
          }
        }
      }

      dummy.position.set(leaf.x, leaf.y, leaf.z);
      dummy.rotation.set(leaf.rx, leaf.ry, leaf.rz);
      dummy.scale.setScalar(leaf.scale);
      dummy.updateMatrix();
      leaf.mesh.setMatrixAt(leaf.index, dummy.matrix);
    }

    this.leafMeshes.forEach((mesh) => {
      mesh.instanceMatrix.needsUpdate = true;
    });
  }

  // ---------- 渲染 ----------

  initPost() {
    const chain = createPostChain(this.renderer, this.scene, this.camera, {
      width: this.width,
      height: this.height,
    });
    this.composer = chain?.composer || null;
    this.bloomPass = chain?.bloom || null;
  }

  start() {
    if (this.rafId || this.disposed) return;
    this.lastTime = 0;
    const loop = () => {
      this.rafId = requestAnimationFrame(loop);
      this.tick();
    };
    this.rafId = requestAnimationFrame(loop);
  }

  stop() {
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = 0;
  }

  tick() {
    const now = performance.now();
    const delta = this.lastTime ? Math.min((now - this.lastTime) / 1000, 0.05) : 0.016;
    this.lastTime = now;
    // 「减少动效」下时间不推进：草木与尘埃保持静止，只保留一帧画面
    if (!this.reduced) this.elapsed += delta;

    tickWind(this.elapsed);

    // 运镜补间放在渲染之前，保证这一帧用的是最新机位
    this.updateMotion(delta);

    if (this.dust) {
      // 尘埃顺着风向缓慢漂移，给空气一点流动感
      this.dust.rotation.y = this.elapsed * 0.012;
      this.dust.position.x = Math.sin(this.elapsed * 0.17) * 0.9;
      this.dust.position.z = Math.cos(this.elapsed * 0.13) * 0.7;
    }

    // 飘叶纯 CPU 驱动，减少动效下不推进
    if (this.leaves && !this.reduced) this.updateLeaves(delta);

    // 天穹跟随相机，任何机位都不会穿出天空
    this.sky.mesh.position.copy(this.camera.position);
    // 相机可能移动，边缘光的受光侧判断需要每帧同步
    syncSunDirection(this.camera, SUN_DIR);

    this.render();
    this.updateFps(delta);
  }

  render() {
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  updateFps(delta) {
    this.fpsTimer += delta;
    this.fpsFrames += 1;
    if (this.fpsTimer >= 0.5) {
      this.fps = Math.round(this.fpsFrames / this.fpsTimer);
      this.fpsTimer = 0;
      this.fpsFrames = 0;
      this.onStats?.({ fps: this.fps });
    }
  }

  resize() {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    if (width === this.width && height === this.height) return;

    this.width = width;
    this.height = height;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
    this.composer?.setSize(width, height);
    this.bloomPass?.setSize(width, height);
    this.render();
  }

  // ---------- 面板控制 ----------

  setRim(enabled) {
    setRimEnabled(enabled);
  }

  setFog(enabled) {
    this.scene.fog = enabled ? this.fog : null;
  }

  setSteps(steps) {
    setGradientSteps(steps);
  }

  /**
   * 机位：overview 总览 / dock 到站
   * 两种状态之间用补间过渡；站与站之间走「沿轨飞行」，不是直线插值。
   */
  setCameraMode(mode, options = {}) {
    if (!this.stations?.length) return;
    const { animate = true } = options;

    if (mode === 'overview') {
      this.cameraMode = 'overview';
      if (!animate || this.reduced) this.applyPose(this.overviewPose);
      else this.animatePose(this.overviewPose, 1000);
      return;
    }

    this.cameraMode = 'dock';
    if (!animate || this.reduced) this.applyPose(this.dockPose(this.currentU));
    else this.animatePose(this.dockPose(this.currentU), 1100);
  }

  /**
   * 到站：挂载文字层并把镜头送到该站
   * 已经在到站态时，镜头沿轨道飞到新站（而不是直线穿过场景），保留「坐车」的感觉。
   */
  focusStation(id, options = {}) {
    const { animate = true, dock = true } = options;
    const index = this.stations.findIndex((station) => station.entry.id === id);
    if (index < 0) return;

    const previousU = this.currentU ?? this.stations[index].u;
    const wasDocked = this.cameraMode === 'dock';
    this.attachBoard(index);

    if (!dock) return;

    this.cameraMode = 'dock';
    if (!animate || this.reduced) {
      this.applyPose(this.dockPose(this.currentU));
      return;
    }

    if (wasDocked) {
      // 距离越远飞得越久，避免相邻站一闪而过
      this.motion = {
        type: 'rail',
        fromU: previousU,
        toU: this.currentU,
        elapsed: 0,
        duration: 800 + Math.abs(this.currentU - previousU) * 3200,
      };
      return;
    }

    this.animatePose(this.dockPose(this.currentU), 1100);
  }

  // 上一站 / 下一站
  stepStation(direction) {
    if (!this.stations?.length) return;
    const next = THREE.MathUtils.clamp(
      (this.activeIndex ?? 0) + direction,
      0,
      this.stations.length - 1,
    );
    this.focusStation(this.stations[next].entry.id);
  }

  // ---------- 运镜 ----------

  capturePose() {
    return {
      position: this.camera.position.clone(),
      target: this.lookTarget.clone(),
      fov: this.camera.fov,
    };
  }

  applyPose(pose, render = true) {
    this.camera.position.copy(pose.position);
    if (this.camera.fov !== pose.fov) {
      this.camera.fov = pose.fov;
      this.camera.updateProjectionMatrix();
    }
    this.camera.lookAt(pose.target);
    this.lookTarget.copy(pose.target);
    if (render) this.render();
  }

  animatePose(pose, duration = 1000) {
    this.motion = {
      type: 'pose',
      from: this.capturePose(),
      to: pose,
      elapsed: 0,
      duration,
    };
  }

  updateMotion(delta) {
    const motion = this.motion;
    if (!motion) return;

    motion.elapsed += delta * 1000;
    const progress = Math.min(1, motion.elapsed / motion.duration);
    // easeInOutCubic：起步与停靠都软，中段快
    const eased = progress < 0.5 ? 4 * progress ** 3 : 1 - Math.pow(-2 * progress + 2, 3) / 2;

    if (motion.type === 'rail') {
      const u = motion.fromU + (motion.toU - motion.fromU) * eased;
      this.applyPose(this.dockPose(u), false);
    } else {
      this.applyPose(
        {
          position: motion.from.position.clone().lerp(motion.to.position, eased),
          target: motion.from.target.clone().lerp(motion.to.target, eased),
          fov: motion.from.fov + (motion.to.fov - motion.from.fov) * eased,
        },
        false,
      );
    }

    if (progress >= 1) this.motion = null;
  }

  dispose() {
    this.disposed = true;
    this.stop();
    this.resizeObserver?.disconnect();

    this.scene.traverse((object) => {
      if (object.geometry) object.geometry.dispose();
      if (!object.material) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material) => material.dispose());
    });

    this.sky?.dispose();
    this.sky?.envMap?.dispose();
    this.board?.dispose?.();
    this.labelAtlas?.dispose?.();
    this.composer?.dispose?.();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
