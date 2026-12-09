/**
 * 三维场景壳（WebGPU 后端）
 *
 * ===== three.js / WebGPU 要点（与本文件相关）=====
 * 1. 本项目 home 页已统一使用 three/webgpu 构建，3D 城市页与其保持一致，
 *    避免同一个站点出现两套渲染器心智模型。
 * 2. WebGPURenderer 支持双后端：默认走 WebGPU，构造时传 { forceWebGL: true } 则走 WebGL2。
 *    这里沿用 home 页的降级策略：先试 WebGPU，初始化失败再回落 WebGL。
 * 3. 初始化是异步的（await renderer.init()），所以本类不能像旧版那样在构造函数里一次性完成，
 *    改为 constructor 只存字段、由外部 await init()。
 * 4. 渲染循环用 renderer.setAnimationLoop()，传 null 即停帧；
 *    配合「按需渲染」可以在静止时彻底停掉帧循环。
 * 5. OrbitControls 仍从 three/addons 引入（官方 WebGPU 示例也是这么混用的），
 *    它内部会从 'three' 导入基础类，不会影响运行时行为。
 *
 * 相比旧版 WebGL 实现的修复：
 *   - 视口尺寸改用 ResizeObserver，监听器可被正确断开（旧版 bind 每次产生新引用，永远解绑不掉）
 *   - 补天空渐变环境贴图与雾，材质不再"平光"
 *   - 改为按需渲染：静止时停止帧循环
 *   - 显式设置色调映射，输出色彩空间交给渲染器统一处理
 */

import {
  Scene,
  PerspectiveCamera,
  WebGPURenderer,
  Fog,
  Color,
  Vector3,
  CanvasTexture,
  EquirectangularReflectionMapping,
  SRGBColorSpace,
  PMREMGenerator,
  PCFShadowMap,
  HemisphereLight,
  DirectionalLight,
  ACESFilmicToneMapping,
} from 'three/webgpu';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// 天空梯度：顶部深蓝 → 地平线浅灰白 → 地面冷灰
// 下半球刻意用冷灰色而不是暖土色，否则相机俯视时整块画面会泛黄
const SKY_TOP = '#2e5f8f';
const SKY_UPPER = '#6d9dc4';
const SKY_HORIZON = '#cadbe8';
const SKY_BELOW = '#b3c4d0';
const SKY_GROUND = '#7a8792';

// 雾色与地平线一致，远处地形才能自然融进天空
const FOG_COLOR = '#cadbe8';

// 太阳弧线：6 点日出、12 点最高、18 点日落
const SUNRISE_HOUR = 6;
const SUNSET_HOUR = 18;
const SUN_DISTANCE = 1500;
// 低角度与正午的太阳色：低角度偏橙，正午偏暖白
const SUN_LOW_COLOR = '#ff9a5f';
const SUN_HIGH_COLOR = '#fff2dc';
// 黄昏雾色，与白昼雾色按太阳高度插值
const FOG_DUSK_COLOR = '#d9b49c';

export class Scene3D {
  /**
   * @param {HTMLElement} container
   * @param {object} [options]
   * @param {number} [options.pixelRatio] 覆盖默认像素比（移动端降级用）
   * @param {number} [options.shadowMapSize] 阴影贴图尺寸（移动端降级用）
   */
  constructor(container, options = {}) {
    this.container = container;
    this.options = options;

    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.controls = null;

    this.skyTexture = null;
    this.pmremGenerator = null;
    this.envRenderTarget = null;
    this.sunLight = null;
    this.hemiLight = null;
    // 一天中的时刻（6~18 时），默认下午三点，与旧版固定光位接近
    this.timeOfDay = 15;
    // 持续渲染：水面动画期间保持帧循环，静止时仍可停帧
    this.continuous = false;
    // 机位过渡状态（moveCamera 写入，tick 推进）
    this.cameraMove = null;
    // 渲染前回调（水面反射要在主渲染之前更新反射贴图）
    this.beforeRenderCallbacks = new Set();

    this.resizeObserver = null;
    // 帧循环是否在跑。setAnimationLoop(null) 之后置 false
    this.loopActive = false;
    this.needsRender = true;
    // 实际使用的后端，供 UI 展示（webgpu / webgl）
    this.backend = 'webgpu';

    // 显式绑定一次，保证 dispose 时能解绑同一引用
    this.tick = this.tick.bind(this);
    this.handleResize = this.handleResize.bind(this);
    this.handleControlStart = this.handleControlStart.bind(this);
    this.handleControlChange = this.handleControlChange.bind(this);
  }

  /**
   * 异步初始化：等 GPU 适配器就绪后才能建管线
   * 必须在构造之后显式 await 调用
   */
  async init() {
    await this.createRenderer();

    this.createScene();
    this.createCamera();
    await this.setupEnvironment();
    this.setupLighting();
    this.createControls();

    this.observeResize();
    this.startLoop();

    return this.scene;
  }

  /**
   * 优先 WebGPU，失败回落 WebGL2
   * 注意：navigator.gpu 存在只代表浏览器暴露了 API，不代表一定能拿到适配器，
   * 所以还要用 try/catch 兜住 renderer.init() 的失败
   */
  async createRenderer() {
    const hasWebGPU = typeof navigator !== 'undefined' && !!navigator.gpu;
    const baseOptions = { antialias: true };

    try {
      const renderer = new WebGPURenderer(
        hasWebGPU ? baseOptions : { ...baseOptions, forceWebGL: true }
      );
      await renderer.init();
      this.renderer = renderer;
      this.backend = hasWebGPU ? 'webgpu' : 'webgl';
    } catch (error) {
      console.warn('[3D] WebGPU 初始化失败，回落 WebGL 后端：', error);
      const renderer = new WebGPURenderer({ ...baseOptions, forceWebGL: true });
      await renderer.init();
      this.renderer = renderer;
      this.backend = 'webgl';
    }

    const width = this.container.clientWidth || 1;
    const height = this.container.clientHeight || 1;

    // 像素比越高越清晰，但像素量按平方增长，限制到 2 是高分屏的性能折中
    this.renderer.setPixelRatio(
      this.options.pixelRatio ?? Math.min(window.devicePixelRatio || 1, 2)
    );
    this.renderer.setSize(width, height);

    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;

    // 渲染器会自己创建 canvas，挂到容器里即可
    this.container.appendChild(this.renderer.domElement);
  }

  createScene() {
    this.scene = new Scene();
    // 雾的范围会随世界尺度在 applyWorldScale 里调整
    // 起点要比相机到场景中心的距离更远，否则整幅画面会被雾冲淡
    this.scene.fog = new Fog(new Color(FOG_COLOR), 1900, 5200);
  }

  createCamera() {
    const width = this.container.clientWidth || 1;
    const height = this.container.clientHeight || 1;

    this.camera = new PerspectiveCamera(46, width / height, 1, 9000);
    // 机位要足够高、俯角足够大，才能看进水道里；
    // 同时距离不能太远，否则河面在画面里只剩一条细线
    this.camera.position.set(560, 620, 760);
    this.camera.lookAt(0, 30, 0);
  }

  /**
   * 天空渐变 + 环境反射
   *
   * 用一张 Canvas 等距柱状贴图同时充当背景与 PMREM 环境光源：
   *   · 背景与材质反射来自同一份数据，色调天然一致
   *   · 不需要外部 HDR 文件
   */
  async setupEnvironment() {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 512;

    const ctx = canvas.getContext('2d');
    const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
    gradient.addColorStop(0, SKY_TOP);
    gradient.addColorStop(0.38, SKY_UPPER);
    gradient.addColorStop(0.5, SKY_HORIZON);
    gradient.addColorStop(0.53, SKY_BELOW);
    gradient.addColorStop(1, SKY_GROUND);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    const skyTexture = new CanvasTexture(canvas);
    skyTexture.mapping = EquirectangularReflectionMapping;
    skyTexture.colorSpace = SRGBColorSpace;
    skyTexture.needsUpdate = true;

    this.skyTexture = skyTexture;
    this.scene.background = skyTexture;

    // PMREM 把等距柱状贴图预卷积成不同粗糙度级别的环境贴图，
    // PBR 材质靠它得到柔和的天空反射。
    // WebGPU 构建下该流程可能返回 Promise，这里统一 await 一次。
    try {
      this.pmremGenerator = new PMREMGenerator(this.renderer);
      let renderTarget = this.pmremGenerator.fromEquirectangular(skyTexture);
      if (renderTarget && typeof renderTarget.then === 'function') {
        renderTarget = await renderTarget;
      }
      this.envRenderTarget = renderTarget;
      this.scene.environment = renderTarget.texture;
      // 环境光别太抢，主光照仍交给平行光；太亮会把地形冲成灰白、失去对比
      this.scene.environmentIntensity = 0.55;
    } catch (error) {
      // 环境贴图失败不影响主体渲染，退化成纯背景色即可
      console.warn('[3D] 环境贴图生成失败，改用无反射模式：', error);
      this.scene.environment = null;
    }
  }

  setupLighting() {
    // 天空 / 地面半球光，补足阴影处的环境色
    const hemiLight = new HemisphereLight(0xbcd7ea, 0x5a5345, 0.38);
    hemiLight.position.set(0, 600, 0);
    this.scene.add(hemiLight);
    this.hemiLight = hemiLight;

    // 主光源：位置、色温、强度由 setTimeOfDay 统一驱动
    const sun = new DirectionalLight(0xfff2dc, 1.7);
    sun.castShadow = true;
    const shadowSize = this.options.shadowMapSize || 2048;
    sun.shadow.mapSize.set(shadowSize, shadowSize);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 2.5;

    const shadowCamera = sun.shadow.camera;
    shadowCamera.near = 100;
    shadowCamera.far = 4200;
    shadowCamera.left = -1300;
    shadowCamera.right = 1300;
    shadowCamera.top = 1300;
    shadowCamera.bottom = -1300;
    shadowCamera.updateProjectionMatrix();

    this.scene.add(sun);
    this.scene.add(sun.target);
    this.sunLight = sun;

    // 初始时刻在光源建好之后再应用，保证只维护一套光位公式
    this.setTimeOfDay(this.timeOfDay);
  }

  /**
   * 设置一天中的时刻（6~18 时）
   *
   * 只改三样东西：太阳方向、太阳色温/强度、曝光与雾色。
   * 天空渐变贴图与 PMREM 环境贴图不重建 —— 一次重建要几毫秒，
   * 拖动滑杆时会明显卡顿，而"光从哪边来"才是人眼最先读到的信息。
   *
   * @param {number} hour 小时（会被钳到 6~18）
   * @returns {Vector3} 由场景指向太阳的单位向量，供水面高光同步
   */
  setTimeOfDay(hour) {
    const h = Math.min(SUNSET_HOUR, Math.max(SUNRISE_HOUR, hour));
    this.timeOfDay = h;

    const t = (h - SUNRISE_HOUR) / (SUNSET_HOUR - SUNRISE_HOUR);
    // 太阳高度：日出日落为 0，正午为 1
    const elevation = Math.sin(Math.PI * t);

    if (this.sunLight) {
      // 沿东→西的圆弧走，另给一个固定的南向偏移，
      // 让影子始终带南北分量，不会在正午变成一条正东西的细线
      const azimuth = Math.PI * t;
      this.sunLight.position.set(
        Math.cos(azimuth) * SUN_DISTANCE,
        160 + elevation * 960,
        520
      );
      this.sunLight.target.position.set(0, 0, 0);
      this.sunLight.target.updateMatrixWorld();

      this.sunLight.intensity = 0.35 + elevation * 1.35;
      this.sunLight.color
        .set(SUN_LOW_COLOR)
        .lerp(new Color(SUN_HIGH_COLOR), elevation);
    }

    if (this.hemiLight) {
      this.hemiLight.intensity = 0.2 + elevation * 0.22;
    }

    if (this.renderer) {
      this.renderer.toneMappingExposure = 0.9 + elevation * 0.15;
    }

    if (this.scene?.fog) {
      this.scene.fog.color
        .set(FOG_DUSK_COLOR)
        .lerp(new Color(FOG_COLOR), elevation);
    }

    if (this.scene) {
      // 环境反射强度随太阳高度收放，日落时整体压暗
      this.scene.environmentIntensity = 0.35 + elevation * 0.25;
    }

    this.invalidate();

    return this.sunLight ? this.sunLight.position.clone().normalize() : new Vector3(0, 1, 0);
  }

  createControls() {
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.set(0, 30, 0);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.06;
    this.controls.minDistance = 120;
    this.controls.maxDistance = 3200;
    // 限制到地平线以上，避免钻到地形下面
    this.controls.maxPolarAngle = Math.PI * 0.48;

    // 交互开始时唤醒帧循环；阻尼未停时 tick 会自己续帧
    this.controls.addEventListener('start', this.handleControlStart);
    // 相机真正发生变化时也必须唤醒，否则单靠 'start' 会在指针未移动时就停帧
    this.controls.addEventListener('change', this.handleControlChange);
    this.controls.update();
  }

  /**
   * 按世界尺度调整雾与阴影范围
   * 世界变大时阴影相机要同步放大，否则边缘的阴影会缺失
   * @param {number} halfSize 世界半径
   */
  applyWorldScale(halfSize) {
    if (!halfSize || !this.scene) return;

    const fog = this.scene.fog;
    if (fog) {
      // 雾起点放在场景近侧之外，只让远景轻微泛白，保留中景的对比度
      fog.near = halfSize * 1.9;
      fog.far = halfSize * 5.2;
    }

    if (this.sunLight) {
      const extent = halfSize * 1.35;
      const shadowCamera = this.sunLight.shadow.camera;
      shadowCamera.left = -extent;
      shadowCamera.right = extent;
      shadowCamera.top = extent;
      shadowCamera.bottom = -extent;
      shadowCamera.far = halfSize * 4.5;
      shadowCamera.updateProjectionMatrix();
      this.sunLight.shadow.needsUpdate = true;
    }

    this.invalidate();
  }

  /** 标记需要重绘并唤醒帧循环 */
  invalidate() {
    this.needsRender = true;
    this.startLoop();
  }

  /**
   * 注册渲染前回调（每次真正要渲染前调用）
   * 水面反射靠它在主渲染之前把场景渲进反射贴图。
   * @returns {Function} 取消注册
   */
  addBeforeRender(callback) {
    this.beforeRenderCallbacks.add(callback);
    return () => this.beforeRenderCallbacks.delete(callback);
  }

  /**
   * 持续渲染开关（水面波纹动画用）
   * 开启后帧循环不会在静止时自动停掉；关闭时补一帧再停，
   * 保证切换开关的瞬间画面状态是最终状态。
   */
  setContinuous(enabled) {
    this.continuous = Boolean(enabled);
    if (this.continuous) {
      this.startLoop();
    } else {
      this.invalidate();
    }
  }

  /** 启动帧循环（已在运行则忽略） */
  startLoop() {
    if (this.loopActive || !this.renderer) return;
    this.loopActive = true;
    this.renderer.setAnimationLoop(this.tick);
  }

  /** 停止帧循环：静止时不占 CPU/GPU */
  stopLoop() {
    if (!this.loopActive || !this.renderer) return;
    this.loopActive = false;
    this.renderer.setAnimationLoop(null);
  }

  handleControlStart() {
    // 用户开始拖动时中断机位过渡，避免"手在拉、程序在拽"
    this.cameraMove = null;
    // 交互开始，唤醒循环；阻尼未停时 tick 会继续续帧
    this.startLoop();
  }

  /**
   * 相机变化时唤醒帧循环
   *
   * 为什么必须有这个监听（而不是只在 'start' 上唤醒）
   *   'start' 在 pointerdown 那一刻触发，此时指针还没移动，
   *   下一帧 controls.update() 会返回 false，needsRender 也是 false，
   *   于是 tick 立刻又把循环停掉 —— 拖动就完全没反应了。
   *   听 'change' 可以保证"只要相机真的变了就一定会有下一帧"，
   *   这也让滚轮缩放、触摸操作同样生效。
   */
  handleControlChange() {
    this.startLoop();
  }

  tick() {
    let cameraChanged = false;

    if (this.cameraMove) {
      cameraChanged = this.updateCameraMove();
    } else if (this.controls) {
      // update() 返回 true 表示相机发生了变化（含阻尼未停的情况）
      cameraChanged = this.controls.update();
    }

    if (this.needsRender || cameraChanged) {
      for (const callback of this.beforeRenderCallbacks) callback();
      this.renderer.render(this.scene, this.camera);
      this.needsRender = false;
    }

    // 没有待渲染内容且阻尼已停 → 彻底停掉帧循环。
    // 水面动画开着时（continuous）保留循环，由外部按节奏调用 invalidate
    if (!this.needsRender && !cameraChanged && !this.continuous) {
      this.stopLoop();
    }
  }

  /** 相机到观察目标的距离，供 UI 做 LOD 与 HUD 展示 */
  getViewDistance() {
    if (!this.camera || !this.controls) return 0;
    return this.camera.position.distanceTo(this.controls.target);
  }

  /**
   * 机位过渡（预设机位 / 复位用）
   * 不引入 TWEEN 依赖：这里只需要一条位置与目标的缓动曲线，
   * 自己算三次缓动比多挂一个动画库更容易控制与调试。
   *
   * @param {object} options
   * @param {number[]} options.position 目标相机位置 [x,y,z]
   * @param {number[]} options.target 目标观察点 [x,y,z]
   * @param {number} [options.duration] 毫秒
   */
  moveCamera({ position, target, duration = 900 }) {
    if (!this.camera || !this.controls) return;

    this.cameraMove = {
      fromPosition: this.camera.position.clone(),
      toPosition: new Vector3(...position),
      fromTarget: this.controls.target.clone(),
      toTarget: new Vector3(...target),
      start: performance.now(),
      duration: Math.max(1, duration),
    };
    this.startLoop();
  }

  /** 推进机位过渡，返回本帧相机是否发生变化 */
  updateCameraMove() {
    const move = this.cameraMove;
    if (!move) return false;

    const t = Math.min(1, (performance.now() - move.start) / move.duration);
    // 三次 smoothstep：起止速度为 0，看起来像"镜头被推过去"
    const eased = t * t * (3 - 2 * t);

    this.camera.position.lerpVectors(move.fromPosition, move.toPosition, eased);
    this.controls.target.lerpVectors(move.fromTarget, move.toTarget, eased);
    this.camera.lookAt(this.controls.target);
    this.needsRender = true;

    if (t >= 1) {
      this.cameraMove = null;
      this.controls.update();
    }

    return true;
  }

  observeResize() {
    this.resizeObserver = new ResizeObserver(this.handleResize);
    this.resizeObserver.observe(this.container);
  }

  handleResize() {
    if (!this.renderer || !this.container || !this.camera) return;

    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (width === 0 || height === 0) return;

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.invalidate();
  }

  /** 供 UI 展示的渲染统计（不同后端字段可能略有差异，统一兜底） */
  getRenderStats() {
    const info = this.renderer?.info;
    if (!info) return { drawCalls: 0, triangles: 0 };

    const render = info.render || {};
    return {
      drawCalls: render.calls ?? render.drawCalls ?? 0,
      triangles: render.triangles ?? 0,
    };
  }

  dispose() {
    // 先停帧循环，避免释放过程中还在渲染
    this.stopLoop();
    this.beforeRenderCallbacks.clear();

    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }

    if (this.controls) {
      this.controls.removeEventListener('start', this.handleControlStart);
      this.controls.removeEventListener('change', this.handleControlChange);
      this.controls.dispose();
      this.controls = null;
    }

    // 释放场景内所有几何与材质
    if (this.scene) {
      this.scene.traverse((child) => {
        if (child.geometry) child.geometry.dispose();
        if (child.material) {
          const materials = Array.isArray(child.material) ? child.material : [child.material];
          materials.forEach((m) => m.dispose());
        }
      });
      this.scene.clear();
    }

    if (this.envRenderTarget) {
      this.envRenderTarget.dispose();
      this.envRenderTarget = null;
    }
    if (this.pmremGenerator) {
      this.pmremGenerator.dispose();
      this.pmremGenerator = null;
    }
    if (this.skyTexture) {
      this.skyTexture.dispose();
      this.skyTexture = null;
    }

    if (this.renderer) {
      const domElement = this.renderer.domElement;
      this.renderer.dispose();
      if (domElement?.parentNode) {
        domElement.parentNode.removeChild(domElement);
      }
      this.renderer = null;
    }

    this.scene = null;
    this.camera = null;
    this.container = null;
  }
}
