// 太阳系总控：渲染器、相机、控制器、后处理、拾取、过渡动画与资源释放
//
// ===== three.js / WebGPU 知识点速览（本文件涉及）=====
// 1. three/webgpu 是一份独立构建，内置 WebGPURenderer 与 TSL 节点系统；
//    3D 相关类必须统一从 'three/webgpu' 导入，否则会加载两份 three 核心，出现 instanceof 失效、包体翻倍。
// 2. WebGPURenderer 兼容两套后端：默认走 WebGPU，构造时传 { forceWebGL: true } 则改走 WebGL2，
//    所以 TSL 写的材质可以自动编译成 WGSL 或 GLSL，一份代码两端渲染。
// 3. 渲染循环用 renderer.setAnimationLoop() 而不是自己写 requestAnimationFrame，
//    它和 WebXR、页面可见性、多后端切换配合得更好。
// 4. 后处理从 r183 起由 PostProcessing 改名为 RenderPipeline，渲染调用也从 renderer.render() 换成 pipeline.render()。
import {
  Scene,
  PerspectiveCamera,
  WebGPURenderer,
  RenderPipeline,
  Timer,
  Vector2,
  Vector3,
  Raycaster,
  ACESFilmicToneMapping,
} from 'three/webgpu';
// pass 是 TSL 的「把场景渲染到离屏纹理」节点，后续泛光就是从它的输出上做
import { pass } from 'three/tsl';
// 泛光节点不在 three/webgpu 主包，位于 addons 的 TSL 节点集合里
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
// OrbitControls 会从 'three'（WebGL 构建）内部导入基础类，官方 WebGPU 示例也是这么混用的，可正常工作
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import { CONFIG } from '../config.js';
import { TEXTURE_FILES } from '../data/planets.js';
import { createStar, createPlanets } from '../bodies/index.js';
import { Cosmos } from './Cosmos.js';
import { loadTextures } from '../utils/textures.js';
import { easeInQuad, lerp } from '../utils/math.js';

// ===== 实例上的关键数据结构 =====
// planets: CelestialBody[]        按数据顺序创建的天体列表，每帧统一 update
// pickTargets: Mesh[]             射线拾取用的隐形球（每个 mesh.userData.body 指回天体实例）
// hovered: CelestialBody | null   当前悬停天体，变化时触发 onHoverChange 回调
// transition: { body, t, fromScale, targetScale } | null
//                                 点击后的放大动画状态机，t 从 0 走到 1，结束后保持不变（页面已切走）
// handlers: { pointermove, pointerdown, pointerup, pointerleave, visibility }
//                                 事件函数集中保存，dispose 时能精确移除
// size: { width, height }         容器尺寸缓存，避免每帧读取布局
export class SolarSystem {
  /**
   * @param {HTMLElement} container 画布容器
   * @param {{ onProgress?: Function, onHoverChange?: Function, onHoverMove?: Function, onSelect?: Function }} callbacks
   */
  constructor(container, callbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;

    // Scene 是场景图的根节点，所有 Object3D 都挂在它下面
    this.scene = new Scene();
    // Timer 是新版计时器（Clock 已废弃）；注意它需要每帧 update() 后 getDelta() 才有值
    this.timer = new Timer();
    // Raycaster 做 CPU 端射线检测，几何数据在 CPU，因此与 WebGPU/WebGL 后端无关
    this.raycaster = new Raycaster();
    // 指针位置用 NDC（归一化设备坐标）：x/y 范围 [-1, 1]，(-2, -2) 表示还没进入画布
    this.pointer = new Vector2(-2, -2);
    this.pointerDirty = false;
    this.pressPosition = { x: 0, y: 0 };

    this.planets = [];
    // 拾取目标单独维护，避免每次遍历整棵场景树
    this.pickTargets = [];
    this.hovered = null;
    this.transition = null;

    this.paused = false;
    this.timeScale = CONFIG.timeScale.default;
    this.orbitsVisible = true;
    this.backend = 'webgpu';
    this.destroyed = false;
    this.size = { width: 1, height: 1 };
  }

  async init() {
    // 1. 渲染器：WebGPU 优先，不可用时回落 WebGL 后端
    const created = await this.createRenderer();
    this.renderer = created.renderer;
    this.backend = created.backend;

    this.size = this.getSize();
    // 知识点：像素比越高越清晰但像素量按平方增长，限制到 2 是移动端/高分屏的性能折中
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    // setSize 同时设置 drawingBuffer 尺寸与 canvas 的 CSS 尺寸
    this.renderer.setSize(this.size.width, this.size.height);
    // 知识点：ACES Filmic 是电影级色调映射，能把 >1 的 HDR 亮度平滑压回可显示范围，
    // 太阳那种高亮材质必须配合色调映射 + 泛光才不会一片死白
    this.renderer.toneMapping = ACESFilmicToneMapping;

    // 2. 相机
    // 透视投影四要素：视场角、宽高比、近裁面、远裁面；near/far 跨度越大深度精度越低
    const cameraConfig = CONFIG.camera;
    this.camera = new PerspectiveCamera(
      cameraConfig.fov,
      this.size.width / this.size.height,
      cameraConfig.near,
      cameraConfig.far
    );
    this.camera.position.set(...cameraConfig.position);
    this.camera.lookAt(0, 0, 0);
    // 相机加入场景，便于后续挂载跟随相机的对象
    this.scene.add(this.camera);

    // 3. 轨道控制器
    // 知识点：它接收 domElement 自己监听指针事件，所以传给渲染器的 canvas 而不是容器
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    // 阻尼惯性：必须每帧调用 controls.update() 才会生效
    this.controls.enableDamping = true;
    this.controls.dampingFactor = cameraConfig.damping;
    this.controls.minDistance = cameraConfig.minDistance;
    this.controls.maxDistance = cameraConfig.maxDistance;
    // 限制俯仰角，避免镜头钻到黄道面下方
    this.controls.maxPolarAngle = cameraConfig.maxPolarAngle;
    this.controls.target.set(0, 0, 0);

    // 4. 画布挂载
    // 渲染器会自己创建 canvas（renderer.domElement），挂到容器里即可
    this.renderer.domElement.classList.add('solar-canvas');
    this.container.appendChild(this.renderer.domElement);

    // 5. 贴图并行预加载
    this.textures = await loadTextures(TEXTURE_FILES, {
      base: CONFIG.textureBase,
      // 各向异性过滤：斜视球面时能显著减少贴图糊成一团
      maxAnisotropy: Math.min(8, this.renderer.getMaxAnisotropy?.() ?? 8),
      onProgress: (ratio) => this.callbacks.onProgress?.(ratio),
    });
    // 加载期间组件可能已卸载
    if (this.destroyed) return;

    // 6. 场景内容
    // ctx 汇总相机/渲染器/贴图等共享依赖，由工厂逐层传给各天体
    const ctx = {
      scene: this.scene,
      camera: this.camera,
      renderer: this.renderer,
      textures: this.textures,
    };

    this.cosmos = new Cosmos(ctx);
    this.cosmos.build();
    this.scene.add(this.cosmos.group);

    this.star = createStar(ctx);
    this.star.build();
    this.scene.add(this.star.group);

    this.planets = createPlanets(ctx);
    this.planets.forEach((planet) => {
      planet.build();
      this.scene.add(planet.group);
      this.pickTargets.push(planet.pickMesh);
      planet.setOrbitVisible(this.orbitsVisible);
    });

    // 7. 后处理管线
    this.setupPipeline();

    // 8. 事件与渲染循环
    this.bindEvents();
    this.renderer.setAnimationLoop(() => this.step());
  }

  /** 优先 WebGPU，初始化失败时回落 WebGL */
  async createRenderer() {
    // 知识点：navigator.gpu 存在只代表浏览器暴露了 WebGPU API，不代表一定拿到适配器，
    // 所以还要用 try/catch 兜住 renderer.init() 的失败
    const hasWebGPU = typeof navigator !== 'undefined' && !!navigator.gpu;
    const baseOptions = { antialias: true };

    try {
      const renderer = new WebGPURenderer(hasWebGPU ? baseOptions : { ...baseOptions, forceWebGL: true });
      // init 是异步的：要等 GPU 设备 / 适配器就绪后才能创建管线
      await renderer.init();
      return { renderer, backend: hasWebGPU ? 'webgpu' : 'webgl' };
    } catch (error) {
      console.warn('[solar] WebGPU 初始化失败，回落 WebGL 后端：', error);
      const renderer = new WebGPURenderer({ ...baseOptions, forceWebGL: true });
      await renderer.init();
      return { renderer, backend: 'webgl' };
    }
  }

  /** 场景 + 泛光合成输出（r184 用 RenderPipeline，PostProcessing 已废弃） */
  setupPipeline() {
    // pass() 把整个场景渲染进一张离屏纹理，返回 PassNode
    const scenePass = pass(this.scene, this.camera);
    // getTextureNode() 取出这张纹理对应的节点，可作为后续节点图的输入
    const colorNode = scenePass.getTextureNode();
    // bloom(输入节点, 强度, 半径, 阈值)
    // 阈值决定「多亮才发光」：太阳 HDR 亮度远高于阈值所以必发光，行星本体低于阈值不会糊成雾
    this.bloomPass = bloom(
      colorNode,
      CONFIG.bloom.strength,
      CONFIG.bloom.radius,
      CONFIG.bloom.threshold
    );

    // RenderPipeline 负责把节点图编译成最终渲染通道；outputNode 就是「最后输出什么」的节点表达式
    this.pipeline = new RenderPipeline(this.renderer);
    // 原图 + 泛光叠加后输出
    this.pipeline.outputNode = colorNode.add(this.bloomPass);
  }

  bindEvents() {
    const dom = this.renderer.domElement;

    this.handlers = {
      pointermove: (event) => {
        // 屏幕像素坐标 → NDC：x ∈ [-1,1]，y 需要翻转（屏幕 y 向下，NDC y 向上）
        const rect = dom.getBoundingClientRect();
        this.pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        this.pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
        this.pointerDirty = true;
      },
      pointerdown: (event) => {
        this.pressPosition = { x: event.clientX, y: event.clientY };
      },
      pointerup: (event) => {
        // 拖动视角时不触发跳转
        const moved = Math.hypot(event.clientX - this.pressPosition.x, event.clientY - this.pressPosition.y);
        if (moved > 6 || this.transition) return;
        if (!this.hovered || !this.hovered.data.page) return;
        this.callbacks.onSelect?.(this.hovered);
      },
      pointerleave: () => {
        this.pointerDirty = false;
        this.setHovered(null);
      },
      visibility: () => {
        if (!this.renderer) return;
        // 页面切到后台就停掉渲染循环，避免空转耗电
        if (document.hidden) {
          this.renderer.setAnimationLoop(null);
        } else {
          this.renderer.setAnimationLoop(() => this.step());
        }
      },
    };

    dom.addEventListener('pointermove', this.handlers.pointermove);
    dom.addEventListener('pointerdown', this.handlers.pointerdown);
    dom.addEventListener('pointerup', this.handlers.pointerup);
    dom.addEventListener('pointerleave', this.handlers.pointerleave);
    document.addEventListener('visibilitychange', this.handlers.visibility);

    // 用 ResizeObserver 监听容器尺寸（比监听 window.resize 更准确，侧边栏折叠也能感知）
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.container);
  }

  /** 每帧主循环 */
  step() {
    if (this.destroyed) return;

    // Timer 需要先 update 才能拿到本帧间隔
    this.timer.update();
    // 知识点：帧间隔要做上限保护，切后台再回来时 delta 可能是几十秒，会让天体瞬移
    const rawDelta = Math.min(this.timer.getDelta(), 0.05);
    // 暂停时把时间步长归零，画面照常渲染但天体不再运动
    const delta = this.paused ? 0 : rawDelta * this.timeScale;

    // 更新顺序：先推进运动 → 再跑交互过渡 → 再拾取 → 再过渡动画 → 最后出图
    // 把「运动」和「hover 过渡」分成两套 dt：天体运动受暂停/倍速影响，hover 动画始终按真实时间走
    this.planets.forEach((planet) => planet.update(delta));
    // hover 过渡用原始帧间隔，暂停时也能完成动画
    this.planets.forEach((planet) => planet.updateHoverState(rawDelta));
    this.cosmos.update(rawDelta);

    if (this.pointerDirty) this.updateHoverPick();
    if (this.hovered) {
      const position = this.hovered.getScreenPosition(this.camera, this.size.width, this.size.height);
      this.callbacks.onHoverMove?.(position);
    }

    this.updateTransition(rawDelta);
    // 阻尼惯性需要每帧推进
    this.controls.update();
    // 有后处理时用 pipeline.render() 代替 renderer.render()
    this.pipeline.render();
  }

  /** 射线拾取，仅在指针移动后执行 */
  updateHoverPick() {
    this.pointerDirty = false;
    if (this.transition) return;

    // 知识点：setFromCamera 会把 NDC 坐标反投影成一条世界空间射线
    this.raycaster.setFromCamera(this.pointer, this.camera);
    // 第二个参数 false 表示不递归子节点，拾取球都是叶子节点，能省一层遍历
    const hits = this.raycaster.intersectObjects(this.pickTargets, false);
    // 命中结果按距离从近到远排序，取第一个即可
    this.setHovered(hits.length ? hits[0].object.userData.body : null);
  }

  setHovered(body) {
    if (this.hovered === body) return;
    this.hovered?.setHover(false);
    this.hovered = body;
    body?.setHover(true);

    if (this.renderer) {
      this.renderer.domElement.style.cursor = body ? (body.data.page ? 'pointer' : 'not-allowed') : 'grab';
    }
    this.callbacks.onHoverChange?.(body ? body.data : null);
  }

  /** 按行星 id 取天体实例，供首页目录做悬停联动与点击跳转 */
  getBodyById(id) {
    return this.planets.find((planet) => planet.data.id === id) ?? null;
  }

  /** 点击行星后触发：冻结交互并放大该行星 */
  warpTo(planet) {
    if (!planet || this.transition) return;

    this.controls.enabled = false;
    this.callbacks.onHoverChange?.(null);

    // getWorldPosition 会把父级（公转枢轴、倾角组）的变换累加进来，得到真正的世界坐标
    const worldPosition = new Vector3();
    planet.anchor.getWorldPosition(worldPosition);
    const distance = this.camera.position.distanceTo(worldPosition);

    planet.warping = true;
    this.transition = {
      body: planet,
      t: 0,
      fromScale: planet.currentScale,
      // 放大到足以铺满视口的倍数
      targetScale: Math.min(30, Math.max(4, distance / planet.radius)),
    };
  }

  updateTransition(dt) {
    if (!this.transition) return;
    const transition = this.transition;
    transition.t = Math.min(1, transition.t + dt / CONFIG.transition.zoom);

    const eased = easeInQuad(transition.t);
    // 直接改 Mesh 的 scale：缩放会作用到它的所有子节点（大气、云、环）
    transition.body.mesh.scale.setScalar(lerp(transition.fromScale, transition.targetScale, eased));
    // 冲刺时把泛光拉高，让画面“吞没”在光里
    // 知识点：bloom 的 strength/radius/threshold 都是 uniform 节点，运行时改 .value 即可，无需重建材质
    this.bloomPass.strength.value = lerp(CONFIG.bloom.strength, CONFIG.bloom.warpStrength, eased);
  }

  setTimeScale(value) {
    this.timeScale = value;
  }

  setPaused(value) {
    this.paused = value;
  }

  setOrbitsVisible(visible) {
    this.orbitsVisible = visible;
    this.planets.forEach((planet) => planet.setOrbitVisible(visible));
  }

  resetView() {
    this.camera.position.set(...CONFIG.camera.position);
    this.controls.target.set(0, 0, 0);
    this.controls.update();
  }

  getSize() {
    const rect = this.container.getBoundingClientRect();
    return {
      width: Math.max(1, Math.floor(rect.width)),
      height: Math.max(1, Math.floor(rect.height)),
    };
  }

  resize() {
    if (!this.renderer) return;
    this.size = this.getSize();
    // 宽高比变了必须更新投影矩阵，否则画面会被拉伸
    this.camera.aspect = this.size.width / this.size.height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(this.size.width, this.size.height);
  }

  dispose() {
    this.destroyed = true;
    this.renderer?.setAnimationLoop(null);
    this.resizeObserver?.disconnect();

    const dom = this.renderer?.domElement;
    if (dom && this.handlers) {
      dom.removeEventListener('pointermove', this.handlers.pointermove);
      dom.removeEventListener('pointerdown', this.handlers.pointerdown);
      dom.removeEventListener('pointerup', this.handlers.pointerup);
      dom.removeEventListener('pointerleave', this.handlers.pointerleave);
      document.removeEventListener('visibilitychange', this.handlers.visibility);
    }

    // 知识点：three 不会自动回收 GPU 资源，geometry / material / texture / 渲染器都要手动 dispose，
    // 否则反复进出页面会持续占用显存
    this.controls?.dispose();
    this.planets.forEach((planet) => planet.dispose());
    this.star?.dispose();
    this.cosmos?.dispose();
    this.pipeline?.dispose?.();
    this.renderer?.dispose();
    dom?.remove();

    Object.values(this.textures || {}).forEach((texture) => texture?.dispose?.());
    this.textures = {};
  }
}
