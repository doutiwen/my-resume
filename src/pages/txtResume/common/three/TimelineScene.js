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
  tickWind,
} from './style/materials';
import { sampleWindGust, windUniforms } from './style/wind';
import { createSky } from './style/sky';
import { createPostChain } from './style/post';
import { createStationBoard } from './boards/StationBoard';
import { createBoardMesh, loadBoardTextures } from './boards/bakedBoards';
import { addExhibitStructure } from './world/exhibitStructure';
import {
  BOARD_SIZES,
  CAPABILITY_PANEL_LAYOUT,
  ZONE_BOARD_CENTER_Y,
  getStationStyle,
} from '../pipeline/boardSpecs';
import { prefersReducedMotion } from '../composables/useReducedMotion';
import {
  createBroadleafCrownGeometry,
  createBroadleafTrunkGeometry,
  createConiferCrownGeometry,
  createConiferTrunkGeometry,
  createGrassTuft,
  createLeafGeometry,
  createShrubGeometry,
} from '../vegetation/foliageGeometry';
import { noise2, toFaceted } from '../utils/geometry';
import { ACTION } from '../contracts/interactionActions';
import { BOARD_KEY } from '../contracts/boardKeys';

/**
 * 简历 3D 世界场景
 *
 * 1. 轨道与地形：CatmullRom 曲线（Z 轴即时间）+ 路基 / 铜轨 / 石墩 + 程序化天空、低模地形、植被与风场；
 * 2. 主线站点：每段经历一座站台，牌面文字来自构建期预烘焙贴图（work / project / edu 各自版式与尺寸）；
 * 3. 功能区：入口广场、能力换乘厅（双面板 + 证据分页）、技能机务段、终点站与取票机；
 * 4. 交互：总览 / 到站 / 沿轨飞行三机位；射线拾取处理站点聚焦、项目链接、取票打印与能力切换；
 * 5. 数据：只消费 Vite 插件生成的虚拟模块与预烘焙贴图，运行时不做文字排版。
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

const BASE_STATION_COUNT = 8; // 基础曲线按 8 站设计
const TRACK_EXTEND_PER_STATION = 3.2; // 超过基础站数时，两端各延长半个需求量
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

export class TimelineScene {
  constructor(container, options = {}) {
    this.container = container;
    this.onPick = options.onPick || null;
    this.resume = options.resume;
    this.world = options.world;
    if (!this.resume || !this.world) {
      throw new Error('[TimelineScene] 缺少归一化简历或世界布局清单');
    }
    this.timelineAsc = this.resume.timeline;
    this.pickables = [];
    this.zoneTextures = [];
    this.zones = {};
    this.reduced = prefersReducedMotion();
    this.random = createRandom(20261230);
    // 不用 THREE.Clock：r184 已标记弃用，自己记时间戳即可
    this.lastTime = 0;
    this.elapsed = 0;
    this.rafId = 0;
    this.disposed = false;
    this.bakedTextures = loadBoardTextures(this.world, () => {
      if (!this.disposed) this.render();
    });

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
    this.buildEntryZone();
    this.buildTerminalZone();
    this.buildCapabilityZone();
    this.buildSkillsZone();
    this.buildTerrain();
    this.buildHills();
    this.buildFoliage();
    this.buildGrass();
    this.buildDust();
    this.buildLeaves();
    this.initPost();
    this.setupPicking();

    // 初始停在总览机位，文字层先挂到布局清单指定的默认站
    this.applyPose(this.overviewPose, false);
    const initial =
      this.stations.find((station) => station.entry.id === this.world.initialFocus) ??
      this.stations[0];
    if (initial) this.focusStation(initial.entry.id, { animate: false });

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
  // 站点数量超过基础设计时，把轨道沿两端切线延长，避免站台挤在一起
  buildTrackPoints() {
    const base = TRACK_POINTS.map(([x, y, z]) => new THREE.Vector3(x, y, z));
    const stationCount = this.world.timeline.stations.length;
    if (stationCount <= BASE_STATION_COUNT) return base;

    const extend = (stationCount - BASE_STATION_COUNT) * TRACK_EXTEND_PER_STATION * 0.5;
    const backDir = base[0].clone().sub(base[1]).normalize();
    const forwardDir = base[base.length - 1].clone().sub(base[base.length - 2]).normalize();
    const start = base[0].clone().addScaledVector(backDir, extend);
    const end = base[base.length - 1].clone().addScaledVector(forwardDir, extend);
    return [start, ...base, end];
  }

  initCurve() {
    const up = new THREE.Vector3(0, 1, 0);
    this.curve = new THREE.CatmullRomCurve3(this.buildTrackPoints(), false, 'catmullrom', 0.35);
    this.curveLength = this.curve.getLength();

    // 站点顺序与曲线位置由构建期生成的世界布局清单固定，场景不再重复计算
    const entryById = new Map(this.timelineAsc.map((entry) => [entry.id, entry]));
    const layout = this.world.timeline.stations
      .map((station) => {
        const entry = entryById.get(station.entryId);
        if (!entry) return null;
        return { entry, index: station.index, u: station.u };
      })
      .filter(Boolean);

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
      // 右手系：X = 侧向（枕木长轴），Y = 轨面法向，Z = side × localUp（即 -tangent）。
      // 之前直接用 (side, localUp, tangent) 是左手系，setFromRotationMatrix 解出的朝向会歪。
      const forward = new THREE.Vector3().crossVectors(side, localUp).normalize();
      basis.makeBasis(side, localUp, forward);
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

      // 与枕木相同：用右手系基底构造旋转
      const forward = new THREE.Vector3().crossVectors(side, localUp).normalize();
      basis.makeBasis(side, localUp, forward);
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
   * 每站几何一致（悬臂门架 + 站台板 + 铜边信息牌），并各自常驻一块构建期烘焙的完整信息牌；
   * 镜头离开某站时，该站牌面仍保留完整内容，不会退化成序号标签。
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
      group.userData.spotId = layout.entry.id;
      this.scene.add(group);
      this.pickables.push(group);

      const add = (geometry, material, [x, y, z], options = {}) => {
        const mesh = new THREE.Mesh(geometry, material);
        mesh.position.set(x, y, z);
        mesh.castShadow = options.cast !== false;
        mesh.receiveShadow = options.receive === true;
        if (options.rotation) mesh.rotation.set(...options.rotation);
        group.add(mesh);
        return mesh;
      };

      // 站台板 + 门架 + 牌框：按经历类型选择牌面尺寸
      const boardStyle = getStationStyle(layout.entry.type);
      const boardW = boardStyle.width;
      const boardH = boardStyle.height;
      const boardY = boardStyle.centerY;
      addExhibitStructure(
        add,
        { woodDark, plank, stone, copper, panelMaterial, glow },
        {
          platformLength: 3.9,
          boardWidth: boardW,
          boardHeight: boardH,
          boardY,
          beamY: 3.2,
          beamLength: 4.0,
          beamX: 0.3,
          beamHeight: 0.26,
          postTopOffset: 0.4,
          braceFromY: 2.3,
          braceToX: -0.5,
          braceDrop: 0.13,
          lanternY: 2.9,
        },
      );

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

    // 每个站台常驻自己的完整烘焙信息牌（含项目链接点击区域），切站只改运镜状态
    const boards = this.world.assets?.boards ?? {};
    this.stations.forEach((station) => {
      const board = createStationBoard({
        textures: this.bakedTextures,
        boards,
      });
      board.setData(station.entry);
      board.group.position.set(0.1, getStationStyle(station.entry.type).centerY, 0);
      board.group.rotation.y = Math.PI / 2;
      station.group.add(board.group);
      station.board = board;
    });
  }

  // 记录当前激活站台并更新沿轨飞行所需位置
  attachBoard(index) {
    const station = this.stations[index];
    if (!station) return;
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

  // ---------- 入口广场 / 终点站 ----------

  frameAt(u) {
    const up = new THREE.Vector3(0, 1, 0);
    const point = this.curve.getPointAt(u);
    const tangent = this.curve.getTangentAt(u).normalize();
    const side = new THREE.Vector3().crossVectors(tangent, up).normalize();
    const forward = new THREE.Vector3().crossVectors(side, up).normalize();
    return { point, tangent, side, forward, localUp: up.clone() };
  }

  zoneU(id, fallback) {
    const zone = this.world.zones?.find((item) => item.id === id);
    return Number.isFinite(zone?.u) ? zone.u : fallback;
  }

  createZoneFrame(u) {
    const frame = this.frameAt(u);
    const group = new THREE.Group();
    group.position.copy(frame.point);
    group.quaternion.setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(frame.side, frame.localUp, frame.forward),
    );
    this.scene.add(group);
    return { group, frame };
  }

  addPart(parent, geometry, material, [x, y, z], options = {}) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = options.cast !== false;
    mesh.receiveShadow = options.receive === true;
    if (options.rotation) mesh.rotation.set(...options.rotation);
    parent.add(mesh);
    return mesh;
  }

  zoneDockPose(u, options) {
    const {
      sideDistance,
      tangentOffset,
      height,
      targetSide,
      targetHeight,
      fov = SIGN_CAMERA_FOV,
    } = options;
    const frame = this.frameAt(u);
    const aspect = this.camera?.aspect || 1.6;
    const fit = THREE.MathUtils.clamp(1.3 / aspect, 1, 1.55);
    const position = frame.point
      .clone()
      .addScaledVector(frame.side, sideDistance * fit)
      .addScaledVector(frame.tangent, tangentOffset)
      .addScaledVector(frame.localUp, height);
    const target = frame.point
      .clone()
      .addScaledVector(frame.side, targetSide)
      .addScaledVector(frame.localUp, targetHeight);
    return { position, target, fov };
  }

  addBakedPlane(parent, key, position, rotationY = 0) {
    const texture = this.bakedTextures.get(key);
    const meta = this.world.assets?.boards?.[key];
    if (!texture || !meta) return null;
    const mesh = createBoardMesh({
      texture,
      width: meta.widthWorld,
      height: meta.heightWorld,
    });
    if (position) mesh.position.set(...position);
    if (rotationY) mesh.rotation.y = rotationY;
    parent.add(mesh);
    return mesh;
  }

  buildEntryZone() {
    const u = this.zoneU('entry', 0.03);
    const { group } = this.createZoneFrame(u);
    group.userData.spotId = 'entry';
    this.pickables.push(group);

    const woodDark = makeToon(palette.woodDark);
    const plank = makeToon(palette.plank);
    const stone = makeToon(palette.stoneDark);
    const copper = makeMetal(palette.copper, { roughness: 0.44 });
    const panelMaterial = makeToon(palette.panel);
    const glow = makeGlow(palette.accent, 2.6);
    const add = (geometry, material, position, options) =>
      this.addPart(group, geometry, material, position, options);

    // 站前广场平台 + 入口门架 + 主站名牌框
    const boardY = 2.72;
    const boardW = BOARD_SIZES.entry.width;
    const boardH = BOARD_SIZES.entry.height;
    addExhibitStructure(
      add,
      { woodDark, plank, stone, copper, panelMaterial, glow },
      {
        platformLength: 4.4,
        boardWidth: boardW,
        boardHeight: boardH,
        boardY,
        frameStyle: 'entry',
        beamY: 3.66,
        beamLength: 4.4,
        beamX: 0.5,
        beamHeight: 0.28,
        postTopOffset: 0.04,
        braceFromY: 2.35,
        braceToX: -0.45,
        braceDrop: 0.14,
        lanternY: 3.05,
      },
    );

    // 入口牌文字层来自构建期烘焙贴图，头像仍用配置里的图片资源
    const entryGroup = new THREE.Group();
    this.addBakedPlane(entryGroup, BOARD_KEY.entry);
    if (this.resume.basic.avatar) {
      const texture = new THREE.TextureLoader().load(
        this.resume.basic.avatar,
        () => {
          if (!this.disposed) this.render();
        },
        undefined,
        () => {},
      );
      texture.colorSpace = THREE.SRGBColorSpace;
      this.zoneTextures.push(texture);
      const width = BOARD_SIZES.entry.width;
      const padX = 0.16;
      const avatarRadius = 0.34;
      const avatarCenterX = -width / 2 + padX + avatarRadius;
      const avatarY = 0.08;
      const photo = new THREE.Mesh(
        new THREE.CircleGeometry(avatarRadius, 40),
        new THREE.MeshBasicMaterial({ map: texture, transparent: true }),
      );
      photo.position.set(avatarCenterX, avatarY, 0.008);
      entryGroup.add(photo);
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(avatarRadius + 0.015, avatarRadius + 0.048, 48),
        new THREE.MeshBasicMaterial({ color: '#D08040' }),
      );
      ring.position.set(avatarCenterX, avatarY, 0.01);
      entryGroup.add(ring);
    }
    entryGroup.position.set(0.1, boardY, 0);
    entryGroup.rotation.y = Math.PI / 2;
    group.add(entryGroup);

    // 量化指标牌：按数量自动换行排在牌面下方
    const count = (this.resume.summary ?? []).length;
    if (count) {
      const cols = Math.min(count, 4);
      const rows = Math.ceil(count / cols);
      const scale = rows === 1 ? 1 : rows === 2 ? 0.86 : 0.68;
      const plaqueW = BOARD_SIZES.metric.width * scale;
      const plaqueH = BOARD_SIZES.metric.height * scale;
      const spacingZ = plaqueW + 0.12 * scale;
      const spacingY = plaqueH + 0.18 * scale;
      const topRowY = 1.95 - spacingY / 2;
      const plaqueX = 1.55;

      for (let index = 0; index < count; index += 1) {
        const row = Math.floor(index / cols);
        const col = index % cols;
        const rowCount = Math.min(cols, count - row * cols);
        // 相机从局部 +x 侧看过来，屏幕左右与局部 z 相反，这里取负保证指标按数据顺序从左到右
        const z = -(col - (rowCount - 1) / 2) * spacingZ;
        const y = topRowY - row * spacingY;
        const postHeight = Math.max(0.16, y - plaqueH / 2 - 0.19);
        add(new THREE.BoxGeometry(0.07, postHeight, 0.07), woodDark, [
          plaqueX,
          0.19 + postHeight / 2,
          z,
        ]);
        add(new RoundedBoxGeometry(0.06, plaqueH + 0.08, plaqueW + 0.08, 2, 0.025), copper, [
          plaqueX,
          y,
          z,
        ]);
        add(new RoundedBoxGeometry(0.1, plaqueH, plaqueW, 2, 0.02), panelMaterial, [
          plaqueX + 0.025,
          y,
          z,
        ]);

        const contentGroup = new THREE.Group();
        this.addBakedPlane(contentGroup, BOARD_KEY.metric(index));
        contentGroup.position.set(plaqueX + 0.09, y, z);
        contentGroup.rotation.y = Math.PI / 2;
        contentGroup.scale.set(scale, scale, 1);
        group.add(contentGroup);
      }
    }

    this.zones.entry = {
      group,
      u,
      pose: this.zoneDockPose(u, {
        sideDistance: 6.8,
        tangentOffset: 1.8,
        height: 2.85,
        targetSide: 0.75,
        targetHeight: 2.2,
      }),
    };
  }

  buildTerminalZone() {
    const u = this.zoneU('terminal', 0.97);
    const { group } = this.createZoneFrame(u);
    group.userData.spotId = 'terminal';
    this.pickables.push(group);

    const woodDark = makeToon(palette.woodDark);
    const plank = makeToon(palette.plank);
    const stone = makeToon(palette.stoneDark);
    const copper = makeMetal(palette.copper, { roughness: 0.44 });
    const panelMaterial = makeToon(palette.panel);
    const glow = makeGlow(palette.accent, 2.8);
    const add = (geometry, material, position, options) =>
      this.addPart(group, geometry, material, position, options);

    // 终点平台 + 门架 + 铭牌框
    const boardY = 2.58;
    const boardW = BOARD_SIZES.terminal.width;
    const boardH = BOARD_SIZES.terminal.height;
    addExhibitStructure(
      add,
      { woodDark, plank, stone, copper, panelMaterial, glow },
      {
        platformLength: 3.9,
        boardWidth: boardW,
        boardHeight: boardH,
        boardY,
        frameStyle: 'terminal',
        beamY: 3.35,
        beamLength: 4.0,
        beamX: 0.3,
        beamHeight: 0.26,
        postTopOffset: 0.25,
        braceFromY: 2.3,
        braceToX: -0.5,
        braceDrop: 0.13,
      },
    );
    this.addBakedPlane(group, BOARD_KEY.terminal, [0.1, boardY, 0], Math.PI / 2);

    // 取票机：可点击触发打印
    const machine = new THREE.Group();
    machine.userData.action = ACTION.print;
    group.add(machine);
    const addMachine = (geometry, material, position, options) =>
      this.addPart(machine, geometry, material, position, options);
    const mx = 1.55;
    // 放在牌面右前方（屏幕右侧），避免被左下角 HUD 挡住
    const mz = -1.15;
    addMachine(new RoundedBoxGeometry(0.5, 1.05, 0.62, 2, 0.05), woodDark, [mx, 0.715, mz], {
      receive: true,
    });
    addMachine(new RoundedBoxGeometry(0.58, 0.07, 0.7, 2, 0.03), copper, [mx, 1.275, mz], {
      cast: false,
    });
    addMachine(new RoundedBoxGeometry(0.04, 0.4, 0.52, 2, 0.015), panelMaterial, [
      mx + 0.26,
      0.93,
      mz,
    ], { cast: false });
    addMachine(new THREE.BoxGeometry(0.05, 0.055, 0.34), glow, [mx + 0.27, 0.47, mz], {
      cast: false,
    });
    addMachine(new THREE.BoxGeometry(0.06, 0.02, 0.36), copper, [mx + 0.26, 0.415, mz], {
      cast: false,
    });

    this.addBakedPlane(machine, BOARD_KEY.ticket, [mx + 0.29, 0.93, mz], Math.PI / 2);

    this.zones.terminal = {
      group,
      u,
      pose: this.zoneDockPose(u, {
        sideDistance: 6.6,
        tangentOffset: 1.5,
        height: 2.7,
        targetSide: 0.75,
        targetHeight: 1.8,
      }),
    };
  }

  // ---------- 能力换乘厅 / 技能机务段 ----------

  // 功能区共用底台：站台板 + 立柱门架 + 铜边牌框；牌面贴图与点击区域由调用方挂载
  createExhibitBase(u, spotId, { platformLength, boardWidth, boardHeight, boardY }) {
    const { group } = this.createZoneFrame(u);
    group.userData.spotId = spotId;
    this.pickables.push(group);

    const materials = {
      woodDark: makeToon(palette.woodDark),
      plank: makeToon(palette.plank),
      stone: makeToon(palette.stoneDark),
      copper: makeMetal(palette.copper, { roughness: 0.44 }),
      panelMaterial: makeToon(palette.panel),
      glow: makeGlow(palette.accent, 2.6),
    };
    const add = (geometry, material, position, options) =>
      this.addPart(group, geometry, material, position, options);

    addExhibitStructure(add, materials, {
      platformLength,
      boardWidth,
      boardHeight,
      boardY,
      lanternY: boardY + 0.35,
    });

    return { group };
  }

  // 能力换乘厅：左菜单 + 右详情双面板，切能力/翻页只换贴图与点击区域
  buildCapabilityZone() {
    const u = this.zoneU('capability', 0.77);
    const menuSize = BOARD_SIZES.capabilityMenu;
    const detailSize = BOARD_SIZES.capabilityDetail;
    const totalWidth = CAPABILITY_PANEL_LAYOUT.totalWidth;
    const boardY = CAPABILITY_PANEL_LAYOUT.centerY;
    const { group } = this.createExhibitBase(u, 'capability', {
      platformLength: 4.4,
      boardWidth: totalWidth,
      boardHeight: menuSize.height,
      boardY,
    });

    const menuGroup = new THREE.Group();
    const detailGroup = new THREE.Group();
    menuGroup.position.set(0.1, boardY, CAPABILITY_PANEL_LAYOUT.menuZ);
    detailGroup.position.set(0.1, boardY, CAPABILITY_PANEL_LAYOUT.detailZ);
    menuGroup.rotation.y = Math.PI / 2;
    detailGroup.rotation.y = Math.PI / 2;
    group.add(menuGroup, detailGroup);

    const menuMesh = createBoardMesh({
      texture: null,
      width: menuSize.width,
      height: menuSize.height,
    });
    const detailMesh = createBoardMesh({
      texture: null,
      width: detailSize.width,
      height: detailSize.height,
    });
    const menuHitGroup = new THREE.Group();
    const detailHitGroup = new THREE.Group();
    menuGroup.add(menuMesh, menuHitGroup);
    detailGroup.add(detailMesh, detailHitGroup);

    this.capabilityZone = { menuMesh, detailMesh, menuHitGroup, detailHitGroup };
    this.capabilityState = { id: null, page: 0 };
    const interaction = this.world.interactions?.capability;
    this.capabilityState.id = interaction?.defaultId ?? interaction?.order?.[0] ?? null;
    this.applyCapabilityState(true);

    this.zones.capability = {
      group,
      u,
      pose: this.zoneDockPose(u, {
        sideDistance: 6.4,
        tangentOffset: 1.6,
        height: 2.65,
        targetSide: 0.75,
        targetHeight: 2.15,
      }),
    };
  }

  // 技能机务段：单块烘焙展示牌
  buildSkillsZone() {
    const u = this.zoneU('skills', 0.84);
    const board = BOARD_SIZES.skills;
    const boardY = ZONE_BOARD_CENTER_Y.skills;
    const { group } = this.createExhibitBase(u, 'skills', {
      platformLength: 4.2,
      boardWidth: board.width,
      boardHeight: board.height,
      boardY,
    });
    this.addBakedPlane(group, BOARD_KEY.skills, [0.1, boardY, 0], Math.PI / 2);
    this.zones.skills = {
      group,
      u,
      pose: this.zoneDockPose(u, {
        sideDistance: 5.8,
        tangentOffset: 1.5,
        height: 2.65,
        targetSide: 0.75,
        targetHeight: 2.2,
      }),
    };
  }

  clearHitGroup(group) {
    while (group.children.length) {
      const child = group.children.pop();
      child.geometry?.dispose?.();
      child.material?.dispose?.();
    }
  }

  addHitMesh(parent, { x, y, width, height, userData }) {
    const material = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    material.colorWrite = false;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
    mesh.position.set(x, y, 0.01);
    mesh.frustumCulled = false;
    Object.assign(mesh.userData, userData);
    parent.add(mesh);
    return mesh;
  }

  // 依据当前能力与页码切换菜单/详情贴图，并重建可点击区域：
  // 菜单行 → capability-select；证据条 → 跳转来源站点；页码按钮 → capability-page
  applyCapabilityState(initial = false) {
    const zone = this.capabilityZone;
    if (!zone) return;
    const interaction = this.world.interactions?.capability;
    const id = this.capabilityState?.id;
    const item = id ? interaction?.items?.[id] : null;

    let menuKey = interaction?.empty?.menuKey ?? BOARD_KEY.capabilityMenuEmpty;
    let detailKey = interaction?.empty?.detailKey ?? BOARD_KEY.capabilityDetailEmpty;
    let menuRows = [];
    let pageMeta = null;

    if (item) {
      const pages = item.pages ?? [];
      if (this.capabilityState.page >= pages.length) this.capabilityState.page = 0;
      pageMeta = pages[this.capabilityState.page] ?? null;
      menuKey = item.menuKey;
      detailKey = pageMeta?.key ?? detailKey;
      menuRows = interaction.menuRows ?? [];
    }

    const menuTexture = this.bakedTextures.get(menuKey) ?? null;
    const detailTexture = this.bakedTextures.get(detailKey) ?? null;
    if (zone.menuMesh.material.map !== menuTexture) {
      zone.menuMesh.material.map = menuTexture;
      zone.menuMesh.material.needsUpdate = true;
    }
    if (zone.detailMesh.material.map !== detailTexture) {
      zone.detailMesh.material.map = detailTexture;
      zone.detailMesh.material.needsUpdate = true;
    }

    this.clearHitGroup(zone.menuHitGroup);
    this.clearHitGroup(zone.detailHitGroup);

    menuRows.forEach((row) => {
      this.addHitMesh(zone.menuHitGroup, {
        x: row.x,
        y: row.y,
        width: row.width,
        height: row.height,
        userData: {
          action: ACTION.capabilitySelect,
          capabilityId: row.capabilityId,
        },
      });
    });

    if (pageMeta) {
      (pageMeta.evidence ?? []).forEach((rect) => {
        this.addHitMesh(zone.detailHitGroup, {
          x: rect.x,
          y: rect.y,
          width: rect.width,
          height: rect.height,
          userData: { spotId: rect.entryId },
        });
      });
      if (pageMeta.prev) {
        this.addHitMesh(zone.detailHitGroup, {
          ...pageMeta.prev,
          userData: { action: ACTION.capabilityPage, delta: -1 },
        });
      }
      if (pageMeta.next) {
        this.addHitMesh(zone.detailHitGroup, {
          ...pageMeta.next,
          userData: { action: ACTION.capabilityPage, delta: 1 },
        });
      }
    }

    if (!initial) this.render();
  }

  // 切换能力维度：回到第一页
  selectCapability(id) {
    const item = this.world.interactions?.capability?.items?.[id];
    if (!item || this.capabilityState.id === id) return;
    this.capabilityState.id = id;
    this.capabilityState.page = 0;
    this.applyCapabilityState();
  }

  // 能力证据翻页（越界直接忽略）
  changeCapabilityPage(delta) {
    const item = this.world.interactions?.capability?.items?.[this.capabilityState?.id];
    if (!item) return;
    const next = this.capabilityState.page + delta;
    if (next < 0 || next >= (item.pages?.length ?? 0)) return;
    this.capabilityState.page = next;
    this.applyCapabilityState();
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
   * 1. 乔木：针叶（四层垂枝裙摆）与阔叶（多团块树冠 + 分叉枝干）两型；
   * 2. 灌木：低矮多团块灌丛，铺在树间与坡脚；
   * 3. 树桩与倒木：给近景一点破形的横向线条，避免全是立着的绿棒棒；
   * 4. 石块：坡面散石 + 沟底卵石。
   * 全部按「形状 × 颜色」分桶实例化，并叠加风摆顶点动画。
   */
  buildFoliage() {
    const trunkMaterial = makeToon(palette.woodDark);
    const rockMaterial = makeToon(palette.stoneDark);
    // 树干摆动很小，只保留一点顶部偏移；树桩与倒木使用静态材质
    const coniferTrunkMaterial = makeSwayingToon(palette.woodDark, {
      base: 0,
      span: 2.1,
      amplitude: 0.05,
      speed: 0.8,
    });
    const broadleafTrunkMaterial = makeSwayingToon(palette.woodDark, {
      base: 0,
      span: 2.4,
      amplitude: 0.07,
      speed: 0.8,
    });

    // 白色底色 + instanceColor：同一种几何只占一个 draw call，同时每株颜色略有差异
    const leafBaseColors = [palette.leaf, palette.leafDark, palette.leafLight].map(
      (color) => new THREE.Color(color),
    );
    const defaultTint = new THREE.Color(1, 1, 1);
    const coniferLeafMaterial = makeSwayingToon('#ffffff', {
      base: 0.85,
      span: 3.0,
      amplitude: 0.4,
      speed: 0.85,
    });
    const broadleafLeafMaterial = makeSwayingToon('#ffffff', {
      base: 1.25,
      span: 2.25,
      amplitude: 0.42,
      speed: 0.8,
    });
    const bushLeafMaterial = makeSwayingToon('#ffffff', {
      base: 0,
      span: 1.05,
      amplitude: 0.2,
      speed: 1.15,
    });

    const coniferTrunkGeometry = createConiferTrunkGeometry();
    const broadleafTrunkGeometry = createBroadleafTrunkGeometry();
    const coniferGeometries = [createConiferCrownGeometry(0), createConiferCrownGeometry(1)];
    const broadleafGeometries = [createBroadleafCrownGeometry(0), createBroadleafCrownGeometry(1)];
    const bushGeometries = [createShrubGeometry(0), createShrubGeometry(1)];
    const rockGeometry = toFaceted(new THREE.DodecahedronGeometry(0.55, 0));
    const logGeometry = toFaceted(new THREE.CylinderGeometry(0.16, 0.19, 2.2, 6));
    const stumpGeometry = toFaceted(new THREE.CylinderGeometry(0.2, 0.24, 0.55, 6));

    // 分桶收集实例矩阵与可选颜色：同一几何 + 同一材质合并成一个 InstancedMesh
    const groups = new Map();
    const add = (key, geometry, material, matrix, color = null) => {
      if (!groups.has(key)) {
        groups.set(key, { geometry, material, matrices: [], colors: [] });
      }
      const group = groups.get(key);
      group.matrices.push(matrix);
      group.colors.push(color);
    };

    // 同一批植被在明度上做轻微随机偏移，并少量混入偏暖秋色
    const warmTint = new THREE.Color('#B48A3E');
    const tintLeafColor = (warmChance = 0) => {
      const color = leafBaseColors[Math.floor(this.random() * leafBaseColors.length)].clone();
      color.multiplyScalar(0.82 + this.random() * 0.3);
      if (this.random() < warmChance) {
        color.lerp(warmTint, 0.18 + this.random() * 0.12);
      }
      return color;
    };

    const dummy = new THREE.Object3D();

    const upright = (x, y, z, scale, rotY = 0, stretch = [1, 1, 1]) => {
      dummy.rotation.set(0, rotY, 0);
      dummy.position.set(x, y, z);
      dummy.scale.set(scale * stretch[0], scale * stretch[1], scale * stretch[2]);
      dummy.updateMatrix();
      return dummy.matrix.clone();
    };

    // 灌木以根部为原点，只给很小的倾斜，避免整丛悬空或歪倒
    const shrub = (x, y, z, scale, stretch) => {
      dummy.rotation.set(
        (this.random() - 0.5) * 0.2,
        this.random() * Math.PI * 2,
        (this.random() - 0.5) * 0.2,
      );
      dummy.position.set(x, y, z);
      dummy.scale.set(scale * stretch[0], scale * stretch[1], scale * stretch[2]);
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

    // —— 乔木：两种树冠轮廓 × 两套高矮比例，少量小树苗穿插在成树之间
    for (let i = 0; i < 44; i += 1) {
      const spot = this.pickSpot({ minR: 9, maxR: 44, minTrack: 7, minHeight: -2.0, grove: 0.46 });
      if (!spot) continue;

      const { x, z, height } = spot;
      const isSapling = this.random() < 0.22;
      const scale = isSapling
        ? 0.42 + this.random() * 0.24
        : 0.72 + this.random() * 0.7;
      const rotY = this.random() * Math.PI * 2;
      const variant = this.random() < 0.5 ? 0 : 1;
      const color = tintLeafColor(0.08);

      if (this.random() < 0.62) {
        const stretch = isSapling
          ? [0.95, 0.95, 0.95]
          : [
              0.84 + this.random() * 0.26,
              0.95 + this.random() * 0.28,
              0.84 + this.random() * 0.26,
            ];
        add(
          'trunk-conifer',
          coniferTrunkGeometry,
          coniferTrunkMaterial,
          upright(x, height, z, scale, rotY, stretch),
        );
        add(
          `conifer-${variant}`,
          coniferGeometries[variant],
          coniferLeafMaterial,
          upright(x, height, z, scale, rotY, stretch),
          color,
        );
      } else {
        const stretch = isSapling
          ? [0.96, 0.96, 0.96]
          : [
              0.9 + this.random() * 0.25,
              0.88 + this.random() * 0.26,
              0.9 + this.random() * 0.25,
            ];
        add(
          'trunk-broadleaf',
          broadleafTrunkGeometry,
          broadleafTrunkMaterial,
          upright(x, height, z, scale, rotY, stretch),
        );
        add(
          `broadleaf-${variant}`,
          broadleafGeometries[variant],
          broadleafLeafMaterial,
          upright(x, height, z, scale, rotY, stretch),
          color,
        );
      }
    }

    // —— 灌木：两种灌丛轮廓，贴着坡脚与树间，矮而密
    for (let i = 0; i < 56; i += 1) {
      const spot = this.pickSpot({ minR: 7, maxR: 40, minTrack: 4.5, minHeight: -2.6, grove: 0.3 });
      if (!spot) continue;

      const { x, z, height } = spot;
      const scale = 0.72 + this.random() * 0.9;
      const variant = this.random() < 0.5 ? 0 : 1;
      const color = tintLeafColor(0.14);
      const stretch = [
        1.05 + this.random() * 0.45,
        0.82 + this.random() * 0.35,
        0.9 + this.random() * 0.35,
      ];
      add(
        `bush-${variant}`,
        bushGeometries[variant],
        bushLeafMaterial,
        shrub(x, height - 0.02, z, scale, stretch),
        color,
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

    groups.forEach(({ geometry, material, matrices, colors }) => {
      const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
      matrices.forEach((matrix, index) => mesh.setMatrixAt(index, matrix));
      if (colors.some((color) => color)) {
        colors.forEach((color, index) => mesh.setColorAt(index, color ?? defaultTint));
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      }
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
   * - 活动区域跟随镜头：总览覆盖整条轨道周边并放大叶片，到站收拢到当前注视点附近；
   * - 粒子 x/z 在区域边界做环形回绕，粒子总数不随地图范围膨胀；
   * - 休眠叶不再重复写实例矩阵，落叶仍按 休眠 → 空中 → 落地 三态由阵风触发。
   */
  buildLeaves() {
    const LEAF_COUNT = 240;
    // 叶色偏暖（赭黄 / 铜橙 / 强调红），在绿色草地与土坡上才跳得出来
    const LEAF_COLORS = [palette.leafLight, palette.copper, palette.accent];
    const geometry = createLeafGeometry();

    // 总览落叶范围由轨道包围盒推导，覆盖整条线路与两侧近景
    const bounds = new THREE.Box3();
    for (let i = 0; i <= 24; i += 1) bounds.expandByPoint(this.curve.getPointAt(i / 24));
    const center = bounds.getCenter(new THREE.Vector3());
    const size = bounds.getSize(new THREE.Vector3());
    this.leafOverview = {
      centerX: center.x,
      centerZ: center.z,
      halfX: Math.max(28, size.x * 0.62),
      halfZ: Math.max(30, size.z * 0.66),
    };
    this.leafDomain = { ...this.getLeafDomainTarget() };
    this.randomLeafXZ = () => {
      const domain = this.leafDomain;
      return [
        domain.centerX + (this.random() * 2 - 1) * domain.halfX,
        domain.centerZ + (this.random() * 2 - 1) * domain.halfZ,
      ];
    };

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
        const [homeX, homeZ] = this.randomLeafXZ();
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
          homeX,
          homeZ,
          visible: false,
        });
      }
    });

    // 预热：先让部分叶子在空中，首帧就有内容而不是等第一阵风
    const preheatCount = Math.round(LEAF_COUNT * 0.42);
    for (let i = 0; i < preheatCount; i += 1) {
      const leaf = this.leaves[i];
      this.spawnLeaf(leaf);
      leaf.y =
        this.terrainHeight(leaf.x, leaf.z) +
        0.4 +
        this.random() * 2.4 * this.leafDomain.scale;
    }
    // 立刻写一遍实例矩阵，首帧就能看到预热的叶子
    this.updateLeaves(0);
  }

  // 目标落叶区域：总览大范围 + 放大；到站/功能区跟随当前注视点的小范围
  getLeafDomainTarget() {
    if (this.cameraMode === 'overview' && this.leafOverview) {
      return {
        ...this.leafOverview,
        scale: 1.9,
      };
    }
    const target = this.lookTarget ?? CAMERA_TARGET;
    const cameraPos = this.camera?.position;
    const bias = cameraPos ? 0.3 : 0;
    return {
      centerX: cameraPos ? target.x + (cameraPos.x - target.x) * bias : target.x,
      centerZ: cameraPos ? target.z + (cameraPos.z - target.z) * bias : target.z,
      halfX: 17,
      halfZ: 17,
      scale: 1,
    };
  }

  // 让一片休眠叶从它的「老家」起飞，老家位置与阵风带一致，起风时会成片出现
  spawnLeaf(leaf) {
    const dir = windUniforms.direction.value;
    leaf.x = leaf.homeX;
    leaf.z = leaf.homeZ;
    leaf.y = this.terrainHeight(leaf.x, leaf.z) + 0.08;
    const speedFactor = 1 + ((this.leafDomain?.scale ?? 1) - 1) * 0.35;
    const speed = (1.6 + this.random() * 1.8) * speedFactor;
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
    if (!this.leaves?.length) return;
    const dir = windUniforms.direction.value;
    const strength = windUniforms.strength.value;
    const dummy = this.leafDummy;
    const domain = this.leafDomain;
    if (!domain) return;

    // 区域随镜头平滑过渡：总览大范围，到站收拢到站点周围
    const targetDomain = this.getLeafDomainTarget();
    const blend = delta > 0 ? 1 - Math.exp(-delta * 2.6) : 1;
    domain.centerX += (targetDomain.centerX - domain.centerX) * blend;
    domain.centerZ += (targetDomain.centerZ - domain.centerZ) * blend;
    domain.halfX += (targetDomain.halfX - domain.halfX) * blend;
    domain.halfZ += (targetDomain.halfZ - domain.halfZ) * blend;
    domain.scale += (targetDomain.scale - domain.scale) * blend;

    // 环形回绕：飘出区域一侧自动从另一侧回到当前镜头区域
    const wrap = (value, center, half) => {
      const span = half * 2;
      let wrapped = (value - (center - half)) % span;
      if (wrapped < 0) wrapped += span;
      return center - half + wrapped;
    };

    const isOverview = this.cameraMode === 'overview';
    const spawnRate = isOverview ? 4.5 : 2.8;
    const speedFactor = 1 + (domain.scale - 1) * 0.35;
    let anyWritten = false;

    for (let i = 0; i < this.leaves.length; i += 1) {
      const leaf = this.leaves[i];

      // 休眠老家也跟随区域回绕，保证阵风触发位置始终在当前镜头附近
      leaf.homeX = wrap(leaf.homeX, domain.centerX, domain.halfX);
      leaf.homeZ = wrap(leaf.homeZ, domain.centerZ, domain.halfZ);

      if (leaf.state === 0) {
        // 休眠：阵风经过它的「老家」才起飞，起风成片而不是零散乱飞
        if (
          sampleWindGust(leaf.homeX, leaf.homeZ) > 0.88 &&
          this.random() < delta * spawnRate
        ) {
          this.spawnLeaf(leaf);
        }
      } else if (leaf.state === 1) {
        // 空中：向风向目标速度靠拢 + 阵风升力 + 侧向飘摆 + 翻滚
        const gust = sampleWindGust(leaf.x, leaf.z);
        const target = (1.9 + gust * 1.6) * strength * speedFactor;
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

        const wrappedX = wrap(leaf.x, domain.centerX, domain.halfX);
        const wrappedZ = wrap(leaf.z, domain.centerZ, domain.halfZ);
        leaf.x = wrappedX;
        leaf.z = wrappedZ;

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
        const wrappedX = wrap(leaf.x, domain.centerX, domain.halfX);
        const wrappedZ = wrap(leaf.z, domain.centerZ, domain.halfZ);
        if (wrappedX !== leaf.x || wrappedZ !== leaf.z) {
          leaf.x = wrappedX;
          leaf.z = wrappedZ;
          leaf.y = this.terrainHeight(leaf.x, leaf.z) + 0.03;
        }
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

      // 休眠叶保持隐藏且不重复写矩阵，只保留一次缩零写入
      const visible = leaf.scale > 0.001;
      if (!visible && !leaf.visible) continue;
      dummy.position.set(leaf.x, leaf.y, leaf.z);
      dummy.rotation.set(leaf.rx, leaf.ry, leaf.rz);
      dummy.scale.setScalar(leaf.scale * domain.scale);
      dummy.updateMatrix();
      leaf.mesh.setMatrixAt(leaf.index, dummy.matrix);
      leaf.visible = visible;
      anyWritten = true;
    }

    if (anyWritten) {
      this.leafMeshes.forEach((mesh) => {
        mesh.instanceMatrix.needsUpdate = true;
      });
    }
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
  }

  render() {
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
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

  /**
   * 机位：overview 总览 / dock 到站
   * 两种状态之间用补间过渡；站与站之间走「沿轨飞行」，不是直线插值。
   */
  setCameraMode(mode, options = {}) {
    const { animate = true } = options;

    if (mode === 'overview') {
      if (!this.overviewPose) return;
      this.cameraMode = 'overview';
      if (!animate || this.reduced) this.applyPose(this.overviewPose);
      else this.animatePose(this.overviewPose, 1000);
      return;
    }

    if (!this.stations?.length || this.currentU == null) return;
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

  // 聚焦功能区（入口广场 / 终点站）
  focusZone(id, options = {}) {
    const zone = this.zones?.[id];
    if (!zone) return false;
    const { animate = true, dock = true } = options;
    if (!dock) return true;

    this.cameraMode = 'zone';
    this.currentZoneId = id;
    if (!animate || this.reduced) {
      this.applyPose(zone.pose);
      return true;
    }
    this.animatePose(zone.pose, 1100);
    return true;
  }

  // 镜头是否仍在补间中（一键漫游据此等待到站后再停留）
  isCameraMoving() {
    return Boolean(this.motion);
  }

  // 通用聚焦：时间站点与功能区统一入口
  focusSpot(id, options = {}) {
    if (this.stations.some((station) => station.entry.id === id)) {
      return this.focusStation(id, options);
    }
    return this.focusZone(id, options);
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

  // ---------- 点击拾取 ----------

  // 射线拾取：只检测可交互对象；功能区内的动作优先于父级站点聚焦
  setupPicking() {
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();
    const dom = this.renderer.domElement;

    this.handleCanvasClick = (event) => {
      const hit = this.pickAt(event);
      if (!hit) return;
      if (hit.action === ACTION.capabilitySelect) {
        this.selectCapability(hit.capabilityId);
        return;
      }
      if (hit.action === ACTION.capabilityPage) {
        this.changeCapabilityPage(hit.delta);
        return;
      }
      this.onPick?.(hit);
    };
    this.handleCanvasPointerMove = (event) => {
      const hit = this.pickAt(event);
      dom.style.cursor = hit ? 'pointer' : '';
    };
    dom.addEventListener('click', this.handleCanvasClick);
    dom.addEventListener('pointermove', this.handleCanvasPointerMove);
  }

  pickAt(event) {
    if (!this.pickables?.length) return null;
    const dom = this.renderer.domElement;
    const rect = dom.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;

    this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);

    const hits = this.raycaster.intersectObjects(this.pickables, true);
    for (const hit of hits) {
      let object = hit.object;
      while (object) {
        if (object.userData?.action) {
          return {
            action: object.userData.action,
            spotId: object.userData.spotId ?? null,
            url: object.userData.url ?? null,
            capabilityId: object.userData.capabilityId ?? null,
            delta: object.userData.delta ?? null,
          };
        }
        if (object.userData?.spotId) {
          return { action: null, spotId: object.userData.spotId };
        }
        object = object.parent;
      }
    }
    return null;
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

    const dom = this.renderer.domElement;
    if (this.handleCanvasClick) dom.removeEventListener('click', this.handleCanvasClick);
    if (this.handleCanvasPointerMove) {
      dom.removeEventListener('pointermove', this.handleCanvasPointerMove);
    }
    dom.style.cursor = '';

    this.scene.traverse((object) => {
      if (object.geometry) object.geometry.dispose();
      if (!object.material) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach((material) => material.dispose());
    });

    this.bakedTextures?.forEach((texture) => texture.dispose());
    this.bakedTextures?.clear();
    this.zoneTextures.forEach((texture) => texture.dispose());
    this.zoneTextures = [];
    this.pickables = [];

    this.sky?.dispose();
    this.sky?.envMap?.dispose();
    this.composer?.dispose?.();
    this.renderer.dispose();
    dom.remove();
  }
}
