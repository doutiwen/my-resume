import {
  ACESFilmicToneMapping,
  AmbientLight,
  BoxGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  GridHelper,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  OrthographicCamera,
  PCFSoftShadowMap,
  Plane,
  PlaneGeometry,
  Raycaster,
  RingGeometry,
  Scene,
  SphereGeometry,
  Vector2,
  Vector3,
  WebGPURenderer,
} from 'three/webgpu';
import { CONFIG } from '../config.js';
import { TankModelRegistry } from './models/TankModelRegistry.js';
import { TANK_MODEL_DEFINITIONS } from './models/tankModelDefinitions.js';
import { angleLerp, lerp } from '../utils/math.js';

/**
 * WebGPU 渲染层：
 * - 负责 scene/camera/lights/arena 和实体 Object3D 的创建与回收；
 * - 不存放玩法状态，Transform 由 ECS 决定；
 * - 对外暴露 getMoveBasis/screenToGround，避免 inputSystem 直接依赖 three。
 */
export class GameRenderer {
  constructor(container) {
    this.container = container;
    this.gpu = null;
    this.scene = null;
    this.camera = null;
    this.backend = 'webgpu';

    this.raycaster = new Raycaster();
    this.pointer = new Vector2();
    this.groundPlane = new Plane(new Vector3(0, 1, 0), -1.2);
    this.hitPoint = new Vector3();
    this.forward = new Vector3();
    this.right = new Vector3();
    this.up = new Vector3(0, 1, 0);
    this.cameraTarget = new Vector3();
    this.cameraOffset = new Vector3();

    this.entities = new Map();
    this.seen = new Set();
    this.assets = {};
    this.tankMaterials = new Map();
    this.heroMaterials = new Map();
    this.bulletMaterials = new Map();
    this.models = new TankModelRegistry(TANK_MODEL_DEFINITIONS);
    this.resizeObserver = null;
    this.debugEnabled = false;
  }

  async init() {
    // 默认走 WebGPU；?webgl=1 只用于没有 WebGPU 的本地调试环境
    const forceWebGL = typeof window !== 'undefined'
      && new URLSearchParams(window.location.search).has('webgl');
    if (!forceWebGL && typeof navigator !== 'undefined' && !navigator.gpu) {
      throw new Error('WebGPU not supported');
    }

    const gpu = new WebGPURenderer({ antialias: true, forceWebGL });
    await gpu.init();

    gpu.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    gpu.shadowMap.enabled = true;
    gpu.shadowMap.type = PCFSoftShadowMap;
    gpu.toneMapping = ACESFilmicToneMapping;
    gpu.toneMappingExposure = CONFIG.render.exposure ?? 1.05;

    this.backend = forceWebGL ? 'webgl' : 'webgpu';
    this.gpu = gpu;

    this.scene = new Scene();
    this.scene.background = new Color(CONFIG.render.background);

    this.camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 220);
    this.cameraOffset
      .set(
        Math.sin(CONFIG.camera.azimuth) * Math.cos(CONFIG.camera.elevation),
        Math.sin(CONFIG.camera.elevation),
        Math.cos(CONFIG.camera.azimuth) * Math.cos(CONFIG.camera.elevation),
      )
      .multiplyScalar(CONFIG.camera.distance);

    this.buildLighting();
    this.buildArena();
    this.buildSharedAssets();
    // 现在 url 都为空，preload 立即返回；填 GLB 路径后会在这里异步加载
    await this.models.preload();

    this.container.appendChild(gpu.domElement);
    this.resize();
    this.snapCamera(0, 0);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.container);
  }

  buildLighting() {
    // 降低均匀环境光，让方向光和阴影承担主要造型
    this.scene.add(new AmbientLight(0xffffff, 0.32));
    this.scene.add(new HemisphereLight(0xb7d7ff, 0x1a242b, 0.62));

    // 主太阳光：暖色、高对比、软阴影
    const sun = new DirectionalLight(0xfff2d0, 3.1);
    sun.position.set(22, 34, 16);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -32;
    sun.shadow.camera.right = 32;
    sun.shadow.camera.top = 32;
    sun.shadow.camera.bottom = -32;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 120;
    sun.shadow.bias = -0.00035;
    sun.shadow.normalBias = 0.025;
    this.scene.add(sun);

    // 冷色补光：给金属暗部一点环境细节，但不产生阴影
    const fill = new DirectionalLight(0x8fb6ff, 0.55);
    fill.position.set(-18, 12, -14);
    this.scene.add(fill);

    // 暖色轮廓光：把坦克从背景里勾出来
    const rim = new DirectionalLight(0xffc27a, 0.42);
    rim.position.set(0, 10, -28);
    this.scene.add(rim);
  }

  buildArena() {
    const size = CONFIG.arena.halfSize * 2;

    const groundGeometry = new PlaneGeometry(size, size);
    const groundMaterial = new MeshStandardNodeMaterial({
      color: CONFIG.render.ground,
      roughness: 1,
      metalness: 0,
    });
    const ground = new Mesh(groundGeometry, groundMaterial);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    const grid = new GridHelper(
      size,
      22,
      CONFIG.render.gridMajor,
      CONFIG.render.gridMinor,
    );
    grid.position.y = 0.02;
    this.scene.add(grid);

    const wallHeight = CONFIG.arena.wallHeight;
    const wallThickness = CONFIG.arena.wallThickness;
    const wallMaterial = new MeshStandardNodeMaterial({
      color: CONFIG.render.wall,
      roughness: 0.9,
      metalness: 0.1,
    });
    const horizontalGeometry = new BoxGeometry(size, wallHeight, wallThickness);
    const verticalGeometry = new BoxGeometry(wallThickness, wallHeight, size);

    const walls = [
      { geometry: horizontalGeometry, x: 0, z: -CONFIG.arena.halfSize },
      { geometry: horizontalGeometry, x: 0, z: CONFIG.arena.halfSize },
      { geometry: verticalGeometry, x: -CONFIG.arena.halfSize, z: 0 },
      { geometry: verticalGeometry, x: CONFIG.arena.halfSize, z: 0 },
    ];

    for (const item of walls) {
      const wall = new Mesh(item.geometry, wallMaterial);
      wall.position.set(item.x, wallHeight / 2, item.z);
      wall.castShadow = true;
      wall.receiveShadow = true;
      this.scene.add(wall);
    }

    // 静态掩体：与 AI 寻路、视线遮挡和碰撞共用 config 里的同一份数据
    const coverMaterial = new MeshStandardNodeMaterial({
      color: CONFIG.render.cover,
      roughness: 0.85,
      metalness: 0.15,
    });

    for (const obstacle of CONFIG.arena.obstacles) {
      const height = obstacle.height ?? 1.6;
      const geometry = new BoxGeometry(obstacle.width, height, obstacle.depth);
      const cover = new Mesh(geometry, coverMaterial);
      cover.position.set(obstacle.x, height / 2, obstacle.z);
      cover.castShadow = true;
      cover.receiveShadow = true;
      this.scene.add(cover);
    }
  }

  buildSharedAssets() {
    // 几何体共享，避免每辆坦克/每发子弹都新建 GPU buffer
    this.assets.hull = new BoxGeometry(2.2, 0.9, 3.2);
    this.assets.turret = new BoxGeometry(1.3, 0.6, 1.5);
    this.assets.barrel = new BoxGeometry(0.22, 0.22, 2.4);
    this.assets.track = new BoxGeometry(0.5, 0.55, 3);
    this.assets.bullet = new SphereGeometry(0.16, 10, 8);

    // 英雄坦克几何体：比普通低模多一层装甲、履带、轮组和炮塔细节
    this.assets.heroHullLower = new BoxGeometry(2.5, 0.55, 3.5);
    this.assets.heroHullUpper = new BoxGeometry(2.25, 0.55, 2.9);
    this.assets.heroGlacis = new BoxGeometry(2.25, 0.2, 1.05);
    this.assets.heroTrack = new BoxGeometry(0.55, 0.58, 3.4);
    this.assets.heroFender = new BoxGeometry(0.78, 0.12, 3.5);
    this.assets.heroWheel = new CylinderGeometry(0.3, 0.3, 0.2, 14);
    this.assets.heroTurret = new BoxGeometry(1.65, 0.58, 1.75);
    this.assets.heroTurretFront = new BoxGeometry(1.45, 0.46, 0.55);
    this.assets.heroBarrel = new CylinderGeometry(0.11, 0.14, 2.7, 14);
    this.assets.heroMuzzle = new CylinderGeometry(0.17, 0.17, 0.38, 14);
    this.assets.heroHatch = new CylinderGeometry(0.32, 0.32, 0.14, 16);
    this.assets.heroStorage = new BoxGeometry(0.55, 0.28, 0.75);
    this.assets.heroAntenna = new CylinderGeometry(0.018, 0.018, 0.9, 6);
    this.assets.heroHeadlight = new BoxGeometry(0.2, 0.14, 0.08);
    this.assets.heroExhaust = new CylinderGeometry(0.08, 0.08, 0.4, 8);

    this.assets.trackMaterial = new MeshStandardNodeMaterial({
      color: CONFIG.render.track,
      roughness: 0.95,
      metalness: 0.1,
    });

    // Debug 碰撞体：贴地圆环，跟随坦克移动
    this.assets.debugRing = new RingGeometry(
      CONFIG.tank.radius - 0.05,
      CONFIG.tank.radius,
      40,
    );
    this.assets.debugMaterial = new MeshBasicNodeMaterial({
      color: 0x32f08c,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
    });
  }

  getTankMaterial(color) {
    let material = this.tankMaterials.get(color);
    if (!material) {
      material = new MeshStandardNodeMaterial({
        color,
        metalness: 0.35,
        roughness: 0.62,
      });
      material.emissive?.set(color);
      material.emissiveIntensity = 0.12;
      this.tankMaterials.set(color, material);
    }
    return material;
  }

  getHeroMaterials(accentColor) {
    const key = `hero:${accentColor}`;
    let materials = this.heroMaterials.get(key);
    if (materials) return materials;

    const armor = new MeshStandardNodeMaterial({
      color: 0x5c6b62,
      metalness: 0.38,
      roughness: 0.46,
    });
    armor.emissive?.set(0x101716);
    armor.emissiveIntensity = 0.06;

    const armorDark = new MeshStandardNodeMaterial({
      color: 0x2a3334,
      metalness: 0.45,
      roughness: 0.5,
    });

    const rubber = new MeshStandardNodeMaterial({
      color: 0x0b0f11,
      metalness: 0.04,
      roughness: 0.94,
    });

    const metal = new MeshStandardNodeMaterial({
      color: 0x7a8589,
      metalness: 0.76,
      roughness: 0.32,
    });

    const accent = new MeshStandardNodeMaterial({
      color: accentColor,
      metalness: 0.2,
      roughness: 0.28,
    });
    accent.emissive?.set(accentColor);
    accent.emissiveIntensity = 1.35;

    materials = { armor, armorDark, rubber, metal, accent };
    this.heroMaterials.set(key, materials);
    return materials;
  }

  createHeroTankObject(accentColor) {
    const materials = this.getHeroMaterials(accentColor);
    const group = new Group();

    const addMesh = (geometry, material, x, y, z, rx = 0, ry = 0, rz = 0) => {
      const mesh = new Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.rotation.set(rx, ry, rz);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
      return mesh;
    };

    // 车体：下装甲、上装甲、倾斜首上装甲
    addMesh(this.assets.heroHullLower, materials.armorDark, 0, 0.62, 0);
    addMesh(this.assets.heroHullUpper, materials.armor, 0, 1.02, -0.1);
    addMesh(this.assets.heroGlacis, materials.armor, 0, 1.04, 1.5, -0.55);

    // 履带、挡泥板、负重轮
    for (const side of [-1, 1]) {
      addMesh(this.assets.heroTrack, materials.rubber, side * 1.28, 0.38, 0);
      addMesh(this.assets.heroFender, materials.armorDark, side * 1.28, 0.78, 0);

      for (const z of [-1.25, -0.45, 0.35, 1.15]) {
        addMesh(
          this.assets.heroWheel,
          materials.metal,
          side * 1.3,
          0.38,
          z,
          0,
          0,
          Math.PI / 2,
        );
      }
    }

    // 车灯与尾部排气
    addMesh(this.assets.heroHeadlight, materials.accent, -0.72, 1.08, 1.78);
    addMesh(this.assets.heroHeadlight, materials.accent, 0.72, 1.08, 1.78);
    addMesh(this.assets.heroExhaust, materials.armorDark, 0.62, 0.82, -1.72, Math.PI / 2);

    // 炮塔
    const turret = new Group();
    turret.position.y = 1.36;
    group.add(turret);

    const addTurretMesh = (geometry, material, x, y, z, rx = 0) => {
      const mesh = new Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.rotation.x = rx;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      turret.add(mesh);
      return mesh;
    };

    addTurretMesh(this.assets.heroTurret, materials.armor, 0, 0, 0);
    addTurretMesh(this.assets.heroTurretFront, materials.armorDark, 0, -0.02, 0.95, -0.18);
    addTurretMesh(this.assets.heroHatch, materials.metal, -0.22, 0.37, -0.12);
    addTurretMesh(this.assets.heroStorage, materials.armorDark, -0.58, 0.2, -0.55);
    addTurretMesh(this.assets.heroAntenna, materials.metal, 0.62, 0.72, -0.55);

    // 炮管组：后续后坐动画只需要移动 barrel.position.z
    const barrelGroup = new Group();
    barrelGroup.position.set(0, 0.02, 0.95);
    turret.add(barrelGroup);

    const barrel = new Mesh(this.assets.heroBarrel, materials.metal);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.z = 1.35;
    barrel.castShadow = true;
    barrel.receiveShadow = true;
    barrelGroup.add(barrel);

    const muzzle = new Mesh(this.assets.heroMuzzle, materials.armorDark);
    muzzle.rotation.x = Math.PI / 2;
    muzzle.position.z = 2.65;
    muzzle.castShadow = true;
    barrelGroup.add(muzzle);

    const debugRing = new Mesh(this.assets.debugRing, this.assets.debugMaterial);
    debugRing.rotation.x = -Math.PI / 2;
    debugRing.position.y = 0.06;
    debugRing.visible = this.debugEnabled;
    group.add(debugRing);

    return { group, turret, barrel: barrelGroup, debugRing };
  }

  getBulletMaterial(color) {
    let material = this.bulletMaterials.get(color);
    if (!material) {
      material = new MeshBasicNodeMaterial({ color });
      this.bulletMaterials.set(color, material);
    }
    return material;
  }

  createTankObject(color, variant = 'enemy', modelId = '') {
    // 优先使用已加载的 GLB 模板；没有模板时回退到程序化模型
    const glb = this.models.create(modelId || variant, { color });
    if (glb) {
      this.ensureDebugRing(glb);
      return glb;
    }

    if (variant === 'hero') return this.createHeroTankObject(color);
    return this.createEnemyTankObject(color);
  }

  ensureDebugRing(created) {
    if (created.debugRing) return;

    const debugRing = new Mesh(this.assets.debugRing, this.assets.debugMaterial);
    debugRing.rotation.x = -Math.PI / 2;
    debugRing.position.y = 0.06;
    debugRing.visible = this.debugEnabled;
    created.group.add(debugRing);
    created.debugRing = debugRing;
  }

  createEnemyTankObject(color) {
    const material = this.getTankMaterial(color);
    const group = new Group();

    const hull = new Mesh(this.assets.hull, material);
    hull.position.y = 0.7;
    hull.castShadow = true;
    hull.receiveShadow = true;
    group.add(hull);

    for (const side of [-1, 1]) {
      const track = new Mesh(this.assets.track, this.assets.trackMaterial);
      track.position.set(side * 1.2, 0.38, 0);
      track.castShadow = true;
      track.receiveShadow = true;
      group.add(track);
    }

    const turret = new Group();
    turret.position.y = 1.2;

    const turretMesh = new Mesh(this.assets.turret, material);
    turretMesh.castShadow = true;
    turretMesh.receiveShadow = true;
    turret.add(turretMesh);

    const barrel = new Mesh(this.assets.barrel, material);
    barrel.position.set(0, 0.05, 1.55);
    barrel.castShadow = true;
    turret.add(barrel);

    group.add(turret);

    const debugRing = new Mesh(this.assets.debugRing, this.assets.debugMaterial);
    debugRing.rotation.x = -Math.PI / 2;
    debugRing.position.y = 0.06;
    debugRing.visible = this.debugEnabled;
    group.add(debugRing);

    return { group, turret, debugRing };
  }

  beginSync() {
    this.seen.clear();
  }

  syncTank(
    entity,
    transform,
    turret,
    alpha,
    color,
    variant = 'enemy',
    modelId = '',
  ) {
    let entry = this.entities.get(entity);
    if (!entry) {
      const created = this.createTankObject(color, variant, modelId);
      entry = {
        object: created.group,
        turret: created.turret,
        barrel: created.barrel ?? null,
        debugRing: created.debugRing,
      };
      this.entities.set(entity, entry);
      this.scene.add(entry.object);
    }

    this.seen.add(entity);

    const x = lerp(transform.prevX, transform.x, alpha);
    const z = lerp(transform.prevZ, transform.z, alpha);
    const yaw = angleLerp(transform.prevYaw, transform.yaw, alpha);

    entry.object.position.set(x, 0, z);
    entry.object.rotation.y = yaw;

    if (turret && entry.turret) {
      const turretYaw = angleLerp(turret.prevYaw, turret.yaw, alpha);
      entry.turret.rotation.y = turretYaw - yaw;
    }
  }

  syncBullet(entity, transform, alpha, color) {
    let entry = this.entities.get(entity);
    if (!entry) {
      const mesh = new Mesh(this.assets.bullet, this.getBulletMaterial(color));
      entry = { object: mesh, turret: null, debugRing: null };
      this.entities.set(entity, entry);
      this.scene.add(mesh);
    }

    this.seen.add(entity);

    entry.object.position.set(
      lerp(transform.prevX, transform.x, alpha),
      1.45,
      lerp(transform.prevZ, transform.z, alpha),
    );
  }

  endSync() {
    for (const [entity, entry] of this.entities) {
      if (this.seen.has(entity)) continue;
      this.scene.remove(entry.object);
      this.entities.delete(entity);
    }
  }

  clearEntities() {
    for (const entry of this.entities.values()) {
      this.scene.remove(entry.object);
    }
    this.entities.clear();
    this.seen.clear();
  }

  setDebug(enabled) {
    this.debugEnabled = enabled;
    for (const entry of this.entities.values()) {
      if (entry.debugRing) entry.debugRing.visible = enabled;
    }
  }

  resize() {
    if (!this.gpu || !this.camera) return;

    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    const aspect = width / height;
    const viewHeight = CONFIG.camera.viewHeight;
    const viewWidth = viewHeight * aspect;

    this.camera.left = -viewWidth / 2;
    this.camera.right = viewWidth / 2;
    this.camera.top = viewHeight / 2;
    this.camera.bottom = -viewHeight / 2;
    this.camera.updateProjectionMatrix();

    this.gpu.setSize(width, height);
  }

  /** 相机在 XZ 平面的前/右基向量，用于把 WASD 转成世界空间方向 */
  getMoveBasis() {
    this.camera.getWorldDirection(this.forward);
    this.forward.y = 0;
    if (this.forward.lengthSq() < 1e-6) this.forward.set(0, 0, -1);
    this.forward.normalize();
    this.right.crossVectors(this.forward, this.up).normalize();

    return {
      forwardX: this.forward.x,
      forwardZ: this.forward.z,
      rightX: this.right.x,
      rightZ: this.right.z,
    };
  }

  /** 屏幕 NDC -> 高度为 height 的水平面交点 */
  screenToGround(ndcX, ndcY, height) {
    this.camera.updateMatrixWorld();
    this.pointer.set(ndcX, ndcY);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    this.groundPlane.constant = -height;

    const hit = this.raycaster.ray.intersectPlane(
      this.groundPlane,
      this.hitPoint,
    );
    return hit ? { x: hit.x, z: hit.z } : null;
  }

  updateCamera(targetX, targetZ, frameTime) {
    const dt = Math.min(frameTime, 0.1);
    const blend = 1 - Math.exp(-CONFIG.camera.followLerp * dt);

    this.cameraTarget.x += (targetX - this.cameraTarget.x) * blend;
    this.cameraTarget.z += (targetZ - this.cameraTarget.z) * blend;
    this.cameraTarget.y = 0;

    this.camera.position.copy(this.cameraTarget).add(this.cameraOffset);
    this.camera.lookAt(this.cameraTarget);
  }

  snapCamera(targetX, targetZ) {
    this.cameraTarget.set(targetX, 0, targetZ);
    this.camera.position.copy(this.cameraTarget).add(this.cameraOffset);
    this.camera.lookAt(this.cameraTarget);
    this.camera.updateMatrixWorld();
  }

  render() {
    this.gpu.render(this.scene, this.camera);
  }

  dispose() {
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    this.clearEntities();

    if (this.scene) {
      const geometries = new Set();
      const materials = new Set();

      this.scene.traverse((object) => {
        if (object.geometry) geometries.add(object.geometry);
        if (Array.isArray(object.material)) {
          object.material.forEach((material) => materials.add(material));
        } else if (object.material) {
          materials.add(object.material);
        }
      });

      // 共享资源可能没有挂在当前场景上（例如没有坦克时的 debug ring）
      for (const asset of Object.values(this.assets)) {
        if (asset?.isBufferGeometry) geometries.add(asset);
        if (asset?.isMaterial) materials.add(asset);
      }

      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
      this.scene.clear();
    }

    if (this.gpu) {
      this.gpu.dispose();
      this.gpu.domElement.remove();
    }

    this.gpu = null;
    this.scene = null;
    this.camera = null;
    this.models?.dispose();
    this.tankMaterials.clear();
    this.heroMaterials.clear();
    this.bulletMaterials.clear();
    this.assets = {};
  }
}
