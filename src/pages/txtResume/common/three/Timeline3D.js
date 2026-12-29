import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { buildTimelineLayout, SPAN_PAD, SPAN_Z } from './buildNodes';
import { prefersReducedMotion } from '../composables/useReducedMotion';

/**
 * 纵深时间轴场景（“轨道 + 站牌”）
 *
 * 目标：滚动时让人一眼看懂「我在沿一条时间轨道走」，而不是看到一堆不明所以的线。
 *
 * 语义映射：
 * 1. Z 轴 = 时间，远端是过去，近端是现在；
 * 2. 两条钢轨 + 枕木铺出向里延伸的路，给纵深一个熟悉的参照物；
 * 3. 每个条目 = 一座跨轨门架（工作向上、项目向下），门架顶部的横线 = 这段待了多久；
 * 4. 朱砂色扫描线停在当前条目上，已走过的钢轨同时高亮，作为「读到这里」的指引；
 * 5. 文字（年份 / 时间段 / 职位）一律由 HTML 层渲染，场景里零 3D 文字。
 *
 * 运镜：
 * - 详情页由 setActive 驱动，镜头只在站牌之间滑动并停住，不再随滚动连续飞行
 *   （这一节内容短，连续飞行会在一屏内把全程掠过，什么都看不清）；
 * - 首屏的入场推进仍走 setProgress，与原来的「一次镜头推进」保持一致。
 *
 * 性能：
 * - 按需渲染，收敛即停帧；枕木用 InstancedMesh 一次画完；DPR ≤ 2；不提供旋转 / 拖拽。
 */

const FOG_NEAR = 5; // 雾起点：近处保持清晰
const FOG_FAR = 26; // 雾终点：远端自然淡进背景
const CAM_BACK = 9.5; // 相机落后焦点多少：退远一点，站牌不会糊满画面
const CAM_HEIGHT = 2.9;
const CAM_SIDE = 2.2;
const CAM_FOV = 30;

const TRACK_HALF = 0.5; // 钢轨到中线的距离
const TIE_GAP = 0.7; // 枕木间距
const GATE_HALF = 0.62; // 门架立柱到中线的距离
const RULER_X = -(GATE_HALF + 0.36); // 年份刻度尺的尺身位置（轨道外侧）
const YEAR_LABEL_X = RULER_X - 0.42; // 年份文字锚点：在刻度外端再让开一点
const PASSED_FADE = 2.6; // 已走过的站，在这个距离内淡出
// 站台牌的屏幕尺寸（px）。必须与 TimelineStage.vue 的 .tl__label-node 保持一致，
// 3D 背板就是按这个尺寸反推世界尺寸，才能和 HTML 文字严丝合缝地叠在一起。
const PLATE_WIDTH = 176;
const PLATE_HEIGHT = 64;

export class Timeline3D {
  constructor(container, options = {}) {
    const { timeline = [], span, palette = {}, onLabels } = options;

    this.container = container;
    this.onLabels = onLabels || (() => {});
    // 没有标签消费方（首屏背景）时不画站台牌，避免背景里浮出一堆黑牌子
    this.showPlates = typeof onLabels === 'function';
    this.reduced = prefersReducedMotion();
    this.layout = buildTimelineLayout(timeline, span);
    this.activeId = null;
    this.activeYear = null;
    this.focus = 0;
    this.targetFocus = 0;
    this.rafId = null;
    this.paused = false;
    this.lastLabelKey = '';
    // 到站动画：时间轴用缓动补间，不再每帧追一个比例
    this.tween = null;
    this.tweenDuration = 480;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    this.width = width;
    this.height = height;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    // ACES 只用来压住高光，配色仍是石墨 + 朱砂
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.35;
    this.renderer.shadowMap.enabled = true;
    // r180+ 已弃用 PCFSoft，用 PCF + shadow.radius 得到柔边
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(new THREE.Color(palette.bg || '#0b0b0d'), FOG_NEAR, FOG_FAR);

    this.camera = new THREE.PerspectiveCamera(CAM_FOV, width / height, 0.1, 140);
    // 站台牌背板共用的单位平面，靠 scale 表达不同大小
    this.plateGeometry = new THREE.PlaneGeometry(1, 1);

    this.setupEnvironment();
    this.setupLights();
    this.buildTrack();
    this.buildScale();
    this.buildNowMarker();
    this.buildStations();
    this.buildTraveler();

    this.setPalette(palette);
    this.applyCamera();
    this.syncTraveler();
    this.setupComposer();
    this.render();

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
  }

  // ---------- 场景搭建 ----------

  // 后期链路：RenderPass → Bloom → OutputPass（色调映射与色彩空间交给它统一处理）
  setupComposer() {
    try {
      this.composer = new EffectComposer(this.renderer);
      this.composer.setSize(this.width, this.height);
      this.composer.addPass(new RenderPass(this.scene, this.camera));

      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(this.width, this.height),
        0.16, // 强度：只加一层薄光，不能糊
        0.35, // 半径
        0.9, // 阈值：只有真正过亮的部分溢光
      );
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(new OutputPass());
    } catch (error) {
      // 后期不可用时退回直出，画面信息不受影响
      console.warn('[Timeline3D] 后期管线初始化失败，改为直出', error);
      this.composer = null;
      this.bloomPass = null;
    }
  }

  // 渐变环境贴图：金属必须有东西可反射，否则只能是一块死灰
  setupEnvironment() {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 32;
    const ctx = canvas.getContext('2d');

    const sky = ctx.createLinearGradient(0, 0, 0, 32);
    sky.addColorStop(0, '#3c3c46');
    sky.addColorStop(0.62, '#191920');
    sky.addColorStop(1, '#0b0b0d');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 64, 32);

    // 一个柔光点：给轨头一条不刺眼的高光
    const glow = ctx.createRadialGradient(16, 8, 0, 16, 8, 10);
    glow.addColorStop(0, 'rgba(255, 240, 224, 0.85)');
    glow.addColorStop(1, 'rgba(255, 240, 224, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 64, 32);

    const source = new THREE.CanvasTexture(canvas);
    source.mapping = THREE.EquirectangularReflectionMapping;
    source.colorSpace = THREE.SRGBColorSpace;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envTarget = pmrem.fromEquirectangular(source);
    this.scene.environment = this.envTarget.texture;

    source.dispose();
    pmrem.dispose();
  }

  // 两盏灯够用：半球光打底，唯一的方向光负责轮廓与投影
  setupLights() {
    this.hemiLight = new THREE.HemisphereLight(0x9aa2b4, 0x111117, 1.9);
    this.scene.add(this.hemiLight);

    this.keyLight = new THREE.DirectionalLight(0xfff1e2, 2.8);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(1024, 1024);
    const shadowCamera = this.keyLight.shadow.camera;
    shadowCamera.left = -5;
    shadowCamera.right = 5;
    shadowCamera.top = 5;
    shadowCamera.bottom = -5;
    shadowCamera.near = 0.5;
    shadowCamera.far = 30;
    shadowCamera.updateProjectionMatrix();
    this.keyLight.shadow.bias = -0.0012;
    this.keyLight.shadow.normalBias = 0.02;
    this.keyLight.shadow.radius = 3;

    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);
  }

  buildTrack() {
    // 轨道铺到 NOW 为止：末端要和终点标记对齐，不能多出一截
    const length = this.layout.endZ;

    // 接影地面：只用 ShadowMaterial，背景仍然露出 CSS 的面板渐变
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(26, length + 14),
      new THREE.ShadowMaterial({ color: 0x000000, opacity: 0.42 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, 0, length / 2);
    ground.receiveShadow = true;
    this.scene.add(ground);

    // 钢轨截面：轨底 / 轨腰 / 轨头，三段比一根方柱更像铁轨
    this.railMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.8,
      roughness: 0.42,
    });
    this.railHeadMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.95,
      roughness: 0.2,
    });
    const railProfile = [
      { width: 0.11, height: 0.018, y: 0.044, material: this.railMaterial },
      { width: 0.032, height: 0.05, y: 0.078, material: this.railMaterial },
      { width: 0.062, height: 0.02, y: 0.113, material: this.railHeadMaterial },
    ];
    this.railMeshes = [];
    [-1, 1].forEach((side) => {
      railProfile.forEach((part) => {
        const rail = new THREE.Mesh(
          new THREE.BoxGeometry(part.width, part.height, length),
          part.material,
        );
        rail.position.set(side * TRACK_HALF, part.y, length / 2);
        this.scene.add(rail);
        this.railMeshes.push(rail);
      });
    });

    // 已走过的部分：贴在轨头表面的朱砂亮层，长度随焦点推进
    this.trailMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.2,
      roughness: 0.35,
      transparent: true,
      opacity: 0.85,
    });
    this.trailMeshes = [-1, 1].map((side) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.006, 1), this.trailMaterial);
      mesh.position.set(side * TRACK_HALF, 0.125, 0);
      this.scene.add(mesh);
      return mesh;
    });

    // 枕木：InstancedMesh 一次画完，带真实厚度
    const count = Math.ceil(length / TIE_GAP);
    this.tieMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.05,
      roughness: 0.95,
    });
    this.ties = new THREE.InstancedMesh(
      new THREE.BoxGeometry(TRACK_HALF * 2 + 0.16, 0.035, 0.16),
      this.tieMaterial,
      count,
    );
    const dummy = new THREE.Object3D();
    for (let i = 0; i < count; i += 1) {
      dummy.position.set(0, 0.0175, i * TIE_GAP);
      dummy.updateMatrix();
      this.ties.setMatrixAt(i, dummy.matrix);
    }
    this.scene.add(this.ties);

    // 扣件螺栓：每根枕木两颗，小东西但最像真实轨道
    this.boltMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.9,
      roughness: 0.3,
    });
    const bolts = new THREE.InstancedMesh(
      new THREE.CylinderGeometry(0.014, 0.016, 0.016, 8),
      this.boltMaterial,
      count * 2,
    );
    let boltIndex = 0;
    for (let i = 0; i < count; i += 1) {
      [-1, 1].forEach((side) => {
        dummy.position.set(side * 0.38, 0.043, i * TIE_GAP);
        dummy.updateMatrix();
        bolts.setMatrixAt(boltIndex, dummy.matrix);
        boltIndex += 1;
      });
    }
    this.scene.add(bolts);
  }

  buildScale() {
    const length = this.layout.endZ;

    // 尺身：贴着轨道外侧的一条细轨，让刻度有依附，而不是散落的短线
    this.rulerMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 });
    const spine = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.018, length), this.rulerMaterial);
    spine.position.set(RULER_X, 0.009, length / 2);
    this.scene.add(spine);

    // 刻度：每年一短齿，逢五年一长齿；当前年份换成朱砂
    this.tickMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.55,
      roughness: 0.5,
    });
    this.tickActiveMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      metalness: 0.6,
      roughness: 0.35,
    });
    // 刻度：立起来的短柱，每年一根，逢五年更高；当前年份换成朱砂。
    // 做成竖直的是因为从这个俯视角看，平铺的刻度几乎只剩一条线；
    // 材质用不受光的 Basic，保证远处的刻度也不会被阴影吃掉。
    this.tickMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 });
    this.tickActiveMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const minorGeometry = new THREE.BoxGeometry(0.022, 0.12, 0.022);
    const majorGeometry = new THREE.BoxGeometry(0.03, 0.2, 0.03);

    this.yearTicks = this.layout.years.map((item) => {
      const major = item.year % 5 === 0;
      const height = major ? 0.2 : 0.12;
      const mesh = new THREE.Mesh(major ? majorGeometry : minorGeometry, this.tickMaterial);
      mesh.position.set(RULER_X - 0.04, height / 2, item.z);
      this.scene.add(mesh);
      return { ...item, mesh, major, baseHeight: height };
    });
  }

  // 终点标记：轨道在「至今」处截断，用一条虚线和一组车挡说明时间到此为止。
  // 材质关掉雾：终点离镜头远，吃雾的话会直接消失，标注应当始终可读。
  buildNowMarker() {
    const endZ = this.layout.endZ;

    this.nowMaterial = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      fog: false,
    });

    this.nowLineMaterial = new THREE.LineDashedMaterial({
      color: 0xffffff,
      dashSize: 0.12,
      gapSize: 0.09,
      transparent: true,
      opacity: 0.8,
      fog: false,
    });
    const lineGeometry = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(0, 0.16, endZ),
      new THREE.Vector3(0, 1.62, endZ),
    ]);
    const line = new THREE.Line(lineGeometry, this.nowLineMaterial);
    line.computeLineDistances();
    this.scene.add(line);

    // 虚线顶端一个小横头，让 NOW 文字有个落点
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.018, 0.018), this.nowMaterial);
    head.position.set(0, 1.62, endZ);
    this.scene.add(head);

    // 车挡：两根短柱 + 一根横梁，给轨道一个物理端点
    const postGeometry = new THREE.BoxGeometry(0.03, 0.24, 0.03);
    [-0.52, 0.52].forEach((x) => {
      const post = new THREE.Mesh(postGeometry, this.nowMaterial);
      post.position.set(x, 0.12, endZ);
      this.scene.add(post);
    });
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.026, 0.026), this.nowMaterial);
    bar.position.set(0, 0.24, endZ);
    this.scene.add(bar);
  }

  buildStations() {
    this.records = new Map();

    this.layout.nodes.forEach((node) => {
      // 每座门架共用一份材质，才能在选中时整体换色
      const material = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        metalness: 0.45,
        roughness: 0.45,
      });
      const group = new THREE.Group();

      // 立柱用圆柱，柱脚加底板：比三根方柱像“造出来的东西”
      const postGeometry = new THREE.CylinderGeometry(0.023, 0.023, node.height, 12);
      const baseGeometry = new THREE.BoxGeometry(0.16, 0.016, 0.16);
      [-1, 1].forEach((side) => {
        const post = new THREE.Mesh(postGeometry, material);
        post.position.set(side * GATE_HALF, (node.dir * node.height) / 2, 0);
        post.castShadow = true;
        group.add(post);

        const base = new THREE.Mesh(baseGeometry, material);
        base.position.set(side * GATE_HALF, node.dir * 0.008, 0);
        base.castShadow = true;
        group.add(base);
      });

      // 门架横梁：选中时加粗，作为“当前站”的第二重提示（不只靠颜色）
      const crossbar = new THREE.Mesh(
        new THREE.BoxGeometry(GATE_HALF * 2 + 0.1, 0.05, 0.05),
        material,
      );
      crossbar.position.y = node.dir * node.height;
      group.add(crossbar);

      // 节点板：横梁与立柱的连接件
      const gussetGeometry = new THREE.BoxGeometry(0.08, 0.08, 0.032);
      [-1, 1].forEach((side) => {
        const gusset = new THREE.Mesh(gussetGeometry, material);
        gusset.position.set(side * GATE_HALF, node.dir * (node.height - 0.035), 0);
        group.add(gusset);
      });

      group.position.z = node.startZ;
      this.scene.add(group);

      // 站台牌实体：一块朝向相机的背板 + 吊臂 + 螺栓
      // 文字仍由 HTML 渲染，背板只负责让牌子“挂”在门架上、并被遮住时有暗底
      const plateGroup = new THREE.Group();
      const plateFrame = new THREE.Mesh(
        this.plateGeometry,
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, depthWrite: false }),
      );
      const plateFace = new THREE.Mesh(
        this.plateGeometry,
        new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.96, depthWrite: false }),
      );
      plateFrame.position.z = -0.002; // 稍微退后，露出一圈边框
      plateGroup.add(plateFrame, plateFace);
      plateGroup.visible = false;
      this.scene.add(plateGroup);

      const armMaterial = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        metalness: 0.65,
        roughness: 0.4,
      });
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1, 8), armMaterial);
    const bolt = new THREE.Mesh(new THREE.SphereGeometry(0.026, 10, 10), armMaterial);
      arm.visible = false;
      bolt.visible = false;
      this.scene.add(arm, bolt);

      this.records.set(node.id, {
        node,
        group,
        material,
        crossbar,
        plateGroup,
        plateFrame,
        plateFace,
        arm,
        bolt,
        armMaterial,
        emissiveLevel: 0,
        emissiveTarget: 0,
      });
    });
  }

  buildTraveler() {
    // 扫描线：当前所在时间点的指示物，跨过轨道的朱砂光带 + 中心点
    this.travelerMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xffffff,
      emissiveIntensity: 1.6,
      metalness: 0.2,
      roughness: 0.4,
      transparent: true,
      opacity: 0.95,
    });
    this.traveler = new THREE.Group();

    const scanBar = new THREE.Mesh(
      new THREE.BoxGeometry(TRACK_HALF * 2 + 0.34, 0.012, 0.05),
      this.travelerMaterial,
    );
    scanBar.position.y = 0.14;
    this.traveler.add(scanBar);

    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.035, 14, 14), this.travelerMaterial);
    dot.position.y = 0.16;
    this.traveler.add(dot);

    this.scene.add(this.traveler);
  }

  setPalette(source) {
    this.palette = {
      bg: new THREE.Color(source.bg || '#0b0b0d'),
      dim: new THREE.Color(source.text3 || '#6d6b66'),
      accent: new THREE.Color(source.accent || '#e4573d'),
    };

    if (this.scene.fog) this.scene.fog.color.copy(this.palette.bg);

    // 同一份灰做不同明度：轨道最弱、门架次之、当前站用朱砂
    this.railMaterial.color.copy(this.palette.dim).multiplyScalar(1.05);
    this.railHeadMaterial.color.copy(this.palette.dim).multiplyScalar(1.65);
    this.tieMaterial.color.copy(this.palette.dim).multiplyScalar(0.45);
    this.boltMaterial.color.copy(this.palette.dim).multiplyScalar(1.35);
    this.tickMaterial.color.copy(this.palette.dim).multiplyScalar(1.9);
    this.tickActiveMaterial.color.copy(this.palette.accent);
    this.rulerMaterial.color.copy(this.palette.dim).multiplyScalar(1.2);

    // 终点标记始终是朱砂，不随当前站变化
    this.nowMaterial.color.copy(this.palette.accent);
    this.nowLineMaterial.color.copy(this.palette.accent);
    this.applyYearHighlight();
    this.trailMaterial.color.copy(this.palette.accent);
    this.trailMaterial.emissive.copy(this.palette.accent).multiplyScalar(0.18);
    this.travelerMaterial.color.copy(this.palette.accent);
    this.travelerMaterial.emissive.copy(this.palette.accent);

    // 站台牌：暗底 + 一圈极淡的边；吊臂跟着门架走同一份灰
    this.records.forEach((record) => {
      record.plateFace.material.color.copy(this.palette.bg);
      record.plateFrame.material.color.copy(this.palette.dim).multiplyScalar(0.5);
      record.armMaterial.color.copy(this.palette.dim).multiplyScalar(1.1);
    });

    this.applyNodeColors();
    this.schedule();
  }

  applyNodeColors() {
    const inactive = this.palette.dim.clone().multiplyScalar(1.2);
    this.records.forEach((record, id) => {
      const isActive = id === this.activeId;
      const color = isActive ? this.palette.accent : inactive;
      record.material.color.copy(color);
      // 当前站的自发光由 updateEmissive 缓动上灯，这里只定目标和底色
      record.material.emissive.copy(this.palette.accent);
      record.emissiveTarget = isActive ? 1 : 0;
      if (this.reduced) {
        record.emissiveLevel = record.emissiveTarget;
        record.material.emissiveIntensity = record.emissiveLevel * 0.3;
      }
      // 当前站的牌子边框也换成朱砂，远处保持灰
      record.plateFrame.material.color
        .copy(isActive ? this.palette.accent : this.palette.dim)
        .multiplyScalar(isActive ? 0.9 : 0.5);
      record.armMaterial.color
        .copy(isActive ? this.palette.accent : this.palette.dim)
        .multiplyScalar(isActive ? 0.85 : 1);
      // 吊臂也跟着亮一点，细杆才不会被阴影吃掉
      if (isActive) {
        record.armMaterial.emissive.copy(this.palette.accent).multiplyScalar(0.25);
      } else {
        record.armMaterial.emissive.setHex(0x000000);
      }
      // 横梁加粗：选中态不只靠颜色区分
      record.crossbar.scale.y = isActive ? 1.9 : 1;
    });
  }

  // 把镜头对准某个条目；instant 用于首次挂载，避免开场就飞一段
  setActive(id, instant = false) {
    const record = this.records.get(id);
    if (!record) return;
    if (this.activeId === id && !instant) return;

    this.activeId = id;
    this.activeYear = record.node.startYear;
    this.applyNodeColors();
    this.applyYearHighlight();
    this.focusTo(record.node.startZ, instant);
    this.schedule();
  }

  // 镜头推进：instant 表示首帧直接落位，其余走 480ms 缓动
  focusTo(z, instant = false) {
    this.targetFocus = z;
    if (instant || this.reduced) {
      this.focus = z;
      this.tween = null;
      return;
    }
    this.tween = { from: this.focus, to: z, startedAt: performance.now() };
  }

  // 当前站点的起始年份在刻度尺上换成朱砂，并且拔高一截
  applyYearHighlight() {
    if (!this.yearTicks) return;
    this.yearTicks.forEach((tick) => {
      const active = tick.year === this.activeYear;
      tick.mesh.material = active ? this.tickActiveMaterial : this.tickMaterial;
      const scale = active ? 1.7 : 1;
      tick.mesh.scale.y = scale;
      // 柱子以中心定位，拔高后要重新贴回地面
      tick.mesh.position.y = (tick.baseHeight * scale) / 2;
    });
  }

  // ---------- 相机 ----------

  // 首屏入场推进用：把 0~1 的进度映射成沿轴的焦点位置
  setProgress(progress) {
    const clamped = Math.min(1, Math.max(0, progress));
    const min = SPAN_PAD - 1.4;
    // 焦点从首个节点前推进到末个节点后，覆盖整条轴
    const max = SPAN_PAD + SPAN_Z + 1.4;
    this.targetFocus = min + clamped * (max - min);
    // 首屏是连续滚动驱动，别和到站补间打架
    this.tween = null;
    if (this.reduced) this.focus = this.targetFocus;
    this.schedule();
  }

  applyCamera() {
    this.camera.position.set(CAM_SIDE, CAM_HEIGHT, this.focus - CAM_BACK);
    // 看向站牌中段偏上，门架落在画面中央偏下
    this.camera.lookAt(0, 0.85, this.focus);
    this.camera.updateMatrixWorld(true);
  }

  // 扫描线、已走过的轨道与主光跟随焦点
  syncTraveler() {
    const length = Math.max(0.001, this.focus);
    this.trailMeshes.forEach((mesh) => {
      mesh.scale.z = length;
      mesh.position.z = length / 2;
    });
    this.traveler.position.z = this.focus;

    // 已经走过的站：随焦点前进淡出，避免近景出现一个巨大的空门架
    this.records.forEach((record) => {
      const passed = this.focus - record.node.startZ;
      const fade = Math.max(0, Math.min(1, (PASSED_FADE - passed) / PASSED_FADE));
      record.group.visible = fade > 0.02;
      record.material.transparent = fade < 0.999;
      record.material.opacity = fade;
    });

    // 主光跟着镜头走，阴影投在近处三座门架上，远景交给雾
    // 光位偏陡：影子收在门架脚下，不会横着扫过整条轨道
    this.keyLight.position.set(3.4, 11.5, this.focus + 3.2);
    this.keyLight.target.position.set(0, 0, this.focus);
    this.keyLight.target.updateMatrixWorld();
  }

  // ---------- 标签（世界坐标 → 画布坐标，文字交给 HTML） ----------

  projectLabel(raw) {
    const point = new THREE.Vector3(raw.x, raw.y, raw.z);
    const depth = -point.clone().applyMatrix4(this.camera.matrixWorldInverse).z;
    const isNow = raw.kind === 'now';
    // NOW 在轴的末端，通常已经超出雾的可见范围，但它必须一直可读
    if (depth < 2.6 || (!isNow && depth > FOG_FAR - 1.5)) return null;

    const ndc = point.project(this.camera);
    if (Math.abs(ndc.x) > 1.05 || Math.abs(ndc.y) > 1.08) return null;

    const x = (ndc.x * 0.5 + 0.5) * this.width;
    const opacity = Math.min(1, Math.max(0.18, 1.25 - depth / FOG_FAR));
    const scale = Math.min(1, Math.max(0.45, 7.2 / Math.max(2.6, depth)));
    return {
      ...raw,
      depth,
      x,
      y: (-ndc.y * 0.5 + 0.5) * this.height,
      // 站牌标签一律朝画面内侧展开，避免被舞台边缘裁掉
      side: raw.kind === 'node' ? (x < this.width / 2 ? 1 : -1) : raw.side,
      // 远处同时降低不透明度和字号，模拟透视里的“变小变淡”
      opacity: isNow ? Math.max(0.85, opacity) : opacity,
      scale: isNow ? Math.max(0.72, scale) : scale,
    };
  }

  emitLabels() {
    const raw = [];

    this.yearTicks.forEach((tick) => {
      raw.push({
        key: `year-${tick.year}`,
        kind: 'year',
        text: `${tick.year}`,
        x: YEAR_LABEL_X,
        // 文字排在刻度柱顶部旁边，读起来像尺子上的数字
        y: tick.major ? 0.2 : 0.13,
        z: tick.z,
        active: tick.year === this.activeYear,
      });
    });

    this.records.forEach((record) => {
      const { node } = record;
      // 已经走过的站不再出标签，和门架的淡出保持一致
      if (this.focus - node.startZ > 0.3) return;
      raw.push({
        key: `node-${node.id}`,
        kind: 'node',
        id: node.id,
        text: node.period,
        sub: node.title,
        side: node.side,
        order: node.order,
        duration: node.duration,
        // 挂在门架横梁的外端（左右交替），再抬高一截：牌子与横梁之间留出吊臂
        x: node.side * (GATE_HALF + 0.4),
        y: node.dir * (node.height + 0.36),
        z: node.startZ,
        active: node.id === this.activeId,
      });
    });

    // 终点标记：NOW + 数据更新时间，光靠虚线看不出含义
    raw.push({
      key: 'now',
      kind: 'now',
      text: 'NOW',
      sub: this.layout.endLabel,
      x: 0.16,
      y: 1.7,
      z: this.layout.endZ,
    });

    const labels = raw.map((item) => this.projectLabel(item)).filter(Boolean);
    // 非当前站牌再压暗一档：它的标签可能压在当前门架上，不需要抢注意力
    labels.forEach((item) => {
      if (item.kind === 'node' && !item.active) item.opacity *= 0.72;
    });
    // 远处的年份在屏幕上会挤成一坨：按纵向间距挑，保证每 16px 最多一条
    const years = [];
    labels
      .filter((item) => item.kind === 'year')
      .sort((a, b) => a.depth - b.depth)
      .forEach((item) => {
        if (years.length >= 7) return;
        if (years.some((kept) => Math.abs(kept.y - item.y) < 16)) return;
        years.push(item);
      });
    const nodes = labels
      .filter((item) => item.kind === 'node')
      .sort((a, b) => a.depth - b.depth)
      .slice(0, 6);

    // 远的先画、近的后画，保证近处标签压在上面
    const nowLabel = labels.find((item) => item.kind === 'now');
    const visible = [...years, ...nodes, ...(nowLabel ? [nowLabel] : [])].sort(
      (a, b) => b.depth - a.depth,
    );

    // 站台牌背板每帧跟着标签摆放：先全部收起，再给当前可见的标签挂上
    if (this.showPlates) {
      this.records.forEach((record) => {
        record.plateGroup.visible = false;
        record.arm.visible = false;
        record.bolt.visible = false;
      });
      nodes.forEach((label) => {
        const record = this.records.get(label.id);
        if (record) this.layoutPlate(record, label);
      });
    }

    // 位置取整后再比对，避免每帧把亚像素级变化推给 Vue
    const key = visible
      .map(
        (item) =>
          `${item.key}:${Math.round(item.x)}:${Math.round(item.y)}:${item.opacity.toFixed(2)}:${item.scale.toFixed(2)}:${item.active ? 1 : 0}`,
      )
      .join('|');
    if (key === this.lastLabelKey) return;
    this.lastLabelKey = key;
    this.onLabels(visible);
  }

  // 让 3D 背板与 HTML 标签的屏幕矩形完全重合，并拉出吊臂
  layoutPlate(record, label) {
    const { camera } = this;
    const scale = label.scale;
    const wPx = PLATE_WIDTH * scale;
    const hPx = PLATE_HEIGHT * scale;
    // 与 CSS 的 translate(0,-100%) / translate(-100%,-100%) 对齐：底边贴在锚点上
    const leftPx = label.side > 0 ? label.x : label.x - wPx;
    const topPx = label.y - hPx;

    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const rightV = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    const upV = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);

    // 该深度下画面的半高 / 半宽（世界单位），以及 1px 对应的世界尺寸
    const halfH = Math.tan(((CAM_FOV / 2) * Math.PI) / 180) * label.depth;
    const halfW = halfH * (this.width / this.height);
    const pxToWorld = (halfH * 2) / this.height;

    const center = camera.position
      .clone()
      .addScaledVector(forward, label.depth)
      .addScaledVector(rightV, (((leftPx + wPx / 2) / this.width) * 2 - 1) * halfW)
      .addScaledVector(upV, (1 - ((topPx + hPx / 2) / this.height) * 2) * halfH);

    const panelW = wPx * pxToWorld;
    const panelH = hPx * pxToWorld;

    record.plateGroup.visible = true;
    record.plateGroup.position.copy(center);
    record.plateGroup.quaternion.copy(camera.quaternion);
    record.plateFace.scale.set(panelW, panelH, 1);
    record.plateFrame.scale.set(panelW + pxToWorld * 2, panelH + pxToWorld * 2, 1);
    record.plateFace.material.opacity = 0.96 * label.opacity;
    record.plateFrame.material.opacity = 0.9 * label.opacity;

    // 吊臂：从横梁端斜拉到牌子朝向门架的那条边
    // 注意用数据的左右侧（node.side），而不是屏幕侧：屏幕侧为了防裁切会被翻转
    const beamEnd = new THREE.Vector3(
      record.node.side * GATE_HALF,
      record.node.dir * record.node.height,
      record.node.startZ,
    );
    const beamPx = this.projectPointToScreen(beamEnd);
    // 接在牌子底边上离横梁最近的位置，像一根立杆把牌子挑起来
    const attachX = Math.min(
      Math.max(beamPx ? beamPx.x : leftPx + wPx / 2, leftPx + 12),
      leftPx + wPx - 12,
    );
    const attachOffsetX = ((attachX - (leftPx + wPx / 2)) / wPx) * panelW;
    const attach = center
      .clone()
      .addScaledVector(rightV, attachOffsetX)
      .addScaledVector(upV, -panelH / 2)
      .addScaledVector(forward, -0.004);
    const armVector = attach.clone().sub(beamEnd);
    const armLength = Math.max(0.001, armVector.length());

    record.arm.visible = true;
    record.arm.position.copy(beamEnd).addScaledVector(armVector, 0.5);
    record.arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), armVector.normalize());
    record.arm.scale.set(1, armLength, 1);
    record.bolt.visible = true;
    record.bolt.position.copy(beamEnd);
  }

  // 世界坐标 → 画布像素（用于判断吊臂该接在哪一侧）
  projectPointToScreen(point) {
    const ndc = point.clone().project(this.camera);
    if (ndc.z > 1) return null;
    return {
      x: (ndc.x * 0.5 + 0.5) * this.width,
      y: (-ndc.y * 0.5 + 0.5) * this.height,
    };
  }

  // ---------- 渲染 ----------

  schedule() {
    if (this.rafId != null || this.paused) return;
    this.rafId = requestAnimationFrame(this.loop);
  }

  loop = () => {
    this.rafId = null;
    let animating = false;

    if (this.tween) {
      // 到站：480ms easeInOutCubic，起落都有缓冲，不是每帧追一点
      const t = Math.min(1, (performance.now() - this.tween.startedAt) / this.tweenDuration);
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      this.focus = this.tween.from + (this.tween.to - this.tween.from) * eased;
      if (t >= 1) this.tween = null;
      animating = true;
    } else {
      // 首屏入场那种连续驱动仍用跟随式插值
      const diff = this.targetFocus - this.focus;
      if (Math.abs(diff) > 0.004) {
        this.focus += diff * 0.16;
        animating = true;
      } else {
        this.focus = this.targetFocus;
      }
    }

    const lighting = this.updateEmissive();
    this.applyCamera();
    this.syncTraveler();
    this.render();
    if (animating || lighting) this.schedule();
  };

  // 到站亮灯：门架的自发光强度缓动到目标值，而不是瞬间跳变
  updateEmissive() {
    let moving = false;
    this.records.forEach((record) => {
      const target = record.emissiveTarget ?? 0;
      const current = record.emissiveLevel ?? 0;
      if (Math.abs(target - current) < 0.01) {
        record.emissiveLevel = target;
      } else {
        record.emissiveLevel = current + (target - current) * 0.16;
        moving = true;
      }
      record.material.emissiveIntensity = record.emissiveLevel * 0.3;
    });
    return moving;
  }

  render() {
    // 先摆好站台牌再画，避免背板和文字差一帧
    this.emitLabels();
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  invalidate() {
    this.schedule();
  }

  resize() {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (!width || !height) return;
    this.width = width;
    this.height = height;
    this.renderer.setSize(width, height, false);
    if (this.composer) this.composer.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.applyCamera();
    this.lastLabelKey = '';
    this.render();
  }

  // 打印前后暂停/恢复：避免打印瞬间后台仍在跑帧
  pause() {
    this.paused = true;
    if (this.rafId != null) cancelAnimationFrame(this.rafId);
    this.rafId = null;
  }

  resume() {
    if (!this.paused) return;
    this.paused = false;
    this.schedule();
  }

  dispose() {
    if (this.rafId != null) cancelAnimationFrame(this.rafId);
    this.rafId = null;
    if (this.resizeObserver) this.resizeObserver.disconnect();

    this.scene.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        if (Array.isArray(child.material)) child.material.forEach((item) => item.dispose());
        else child.material.dispose();
      }
    });

    this.renderer.dispose();
    // 环境贴图与后期链路都是渲染目标，需要单独释放
    if (this.envTarget) this.envTarget.dispose();
    if (this.composer && typeof this.composer.dispose === 'function') this.composer.dispose();
    const canvas = this.renderer.domElement;
    if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
    this.records.clear();
  }
}
