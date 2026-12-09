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

export class Scene3D {
  constructor(container) {
    this.container = container;

    this.scene = null;
    this.camera = null;
    this.renderer = null;
    this.controls = null;

    this.skyTexture = null;
    this.pmremGenerator = null;
    this.envRenderTarget = null;
    this.sunLight = null;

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
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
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

    // 主光源：略偏侧光，让山体产生长投影
    const sun = new DirectionalLight(0xfff2dc, 1.7);
    sun.position.set(-720, 880, 620);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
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
    // update() 返回 true 表示相机发生了变化（含阻尼未停的情况）
    const cameraChanged = this.controls ? this.controls.update() : false;

    if (this.needsRender || cameraChanged) {
      this.renderer.render(this.scene, this.camera);
      this.needsRender = false;
    }

    // 没有待渲染内容且阻尼已停 → 彻底停掉帧循环
    if (!this.needsRender && !cameraChanged) {
      this.stopLoop();
    }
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
