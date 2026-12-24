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
import { pass, uniform, vec2, vec3 } from 'three/tsl';
// 以下后处理节点同样位于 addons 的 TSL 节点集合里：
// bloom 泛光 / anamorphic 变形宽银幕光晕 / afterImage 残影 / chromaticAberration 色散
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { anamorphic } from 'three/addons/tsl/display/AnamorphicNode.js';
import { afterImage } from 'three/addons/tsl/display/AfterImageNode.js';
import { chromaticAberration } from 'three/addons/tsl/display/ChromaticAberrationNode.js';
// OrbitControls 会从 'three'（WebGL 构建）内部导入基础类，官方 WebGPU 示例也是这么混用的，可正常工作
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

import { CONFIG } from '../config.js';
import { TEXTURE_FILES } from '../data/planets.js';
import { createStar, createPlanets } from '../bodies/index.js';
import { Cosmos } from './Cosmos.js';
import { loadTextures } from '../utils/textures.js';
import { clamp, damp, easeInQuad, easeOutCubic, lerp } from '../utils/math.js';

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

    // 入场镜头状态：active 期间由时间轴驱动相机，结束后交还给 OrbitControls
    this.intro = {
      active: false,
      elapsed: 0,
      from: new Vector3(...CONFIG.intro.fromPosition),
      to: new Vector3(...CONFIG.camera.position),
    };

    // 空闲自动环绕状态：timer 无操作累计秒数、blend 0~1 的转速系数（用于淡入淡出）
    this.idle = { timer: 0, blend: 0 };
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
    // 启用入场时从更远处起步，由入场时间轴推进到默认视角
    const startPosition = CONFIG.intro.enabled ? CONFIG.intro.fromPosition : cameraConfig.position;
    this.camera.position.set(...startPosition);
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
    // 恒星也参与拾取：简历页挂在太阳上
    this.pickTargets.push(this.star.pickMesh);

    this.planets = createPlanets(ctx);
    this.planets.forEach((planet) => {
      planet.build();
      this.scene.add(planet.group);
      this.pickTargets.push(planet.pickMesh);
      planet.setOrbitVisible(this.orbitsVisible);
    });

    // 7. 后处理管线
    this.setupPipeline();

    // 8. 预热
    //    顺序很关键：此时所有天体还是可见的，compileAsync 才能把它们全部编译到。
    //    compileAsync 内部是靠 render(scene, camera) 遍历场景的，visible=false 的对象会被跳过；
    //    如果先执行 setupIntro（它会把行星整组隐藏），预热就会漏掉行星与轨道，
    //    卡顿会推迟到入场动画里「行星开始展开」的那一帧。
    await this.renderer.compileAsync(this.scene, this.camera);
    // 再真正渲染一帧，把贴图上传、后处理离屏纹理分配也一并吃掉；此时画面被加载遮罩盖住
    this.pipeline.render();

    // 9. 入场初始化：预热完成后才把所有天体归零隐藏，准备逐帧展开
    this.setupIntro();

    // 10. 事件与渲染循环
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

  /** 入场初始化：关闭控制器，把星空/太阳归零，行星按轨道半径分配展开延迟 */
  setupIntro() {
    if (!CONFIG.intro.enabled) {
      this.star.setIntro(1);
      this.cosmos.setIntro(1);
      this.planets.forEach((planet) => planet.setIntro(1));
      return;
    }

    this.intro.active = true;
    this.intro.elapsed = 0;
    // 入场期间禁掉控制器，避免用户输入与镜头时间轴抢相机
    this.controls.enabled = false;

    this.star.setIntro(0);
    this.cosmos.setIntro(0);

    // 按轨道半径由内向外依次展开，和「行星从太阳位置长出来」的观感一致
    [...this.planets]
      .sort((a, b) => a.orbitRadius - b.orbitRadius)
      .forEach((planet, index) => {
        planet.introDelay = CONFIG.intro.planetDelay + index * CONFIG.intro.planetStagger;
        planet.setIntro(0);
      });
  }

  /** 入场镜头：相机推进 + 星空与太阳点亮 + 行星依次展开 */
  updateIntro(dt) {
    if (!this.intro.active) return;

    const cfg = CONFIG.intro;
    this.intro.elapsed += dt;
    const elapsed = this.intro.elapsed;

    // 1. 星空与太阳先点亮，画面从纯黑里浮出来
    const fade = easeOutCubic(Math.min(1, elapsed / cfg.fadeDuration));
    this.cosmos.setIntro(fade);
    this.star.setIntro(fade);

    // 2. 相机从远处缓出到默认视角
    const t = Math.min(1, elapsed / cfg.duration);
    this.camera.position.lerpVectors(this.intro.from, this.intro.to, easeOutCubic(t));
    this.camera.lookAt(0, 0, 0);

    // 3. 行星依次展开：延迟到点后按 planetDuration 缓出
    let allSettled = true;
    this.planets.forEach((planet) => {
      const local = clamp((elapsed - planet.introDelay) / cfg.planetDuration, 0, 1);
      planet.setIntro(easeOutCubic(local));
      if (local < 1) allSettled = false;
    });

    if (t >= 1 && allSettled) this.finishIntro();
  }

  /** 结束入场（自然结束或用户打断），把相机与控制器交还正常流程 */
  finishIntro() {
    if (!this.intro.active) return;

    this.intro.active = false;
    this.camera.position.copy(this.intro.to);
    this.camera.lookAt(0, 0, 0);

    this.star.setIntro(1);
    this.cosmos.setIntro(1);
    this.planets.forEach((planet) => planet.setIntro(1));

    this.controls.enabled = true;
    // 让控制器以当前相机位置重建内部球坐标，避免下一帧视角跳变
    this.controls.update();
  }

  /** 任何用户输入都调用：重置空闲计时并立刻停下自动环绕 */
  markActivity() {
    this.idle.timer = 0;
    this.idle.blend = 0;
  }

  /**
   * 空闲自动环绕：无操作超过 delay 后缓慢绕太阳转，任何输入立即打断
   * 不用 OrbitControls.autoRotate，因为它的角度按帧累加，高刷屏上会转得更快
   */
  updateIdle(dt) {
    const cfg = CONFIG.idle;
    // 入场、跳转、悬停、暂停都不该自动转；悬停时停住是为了让用户盯得住行星
    const blocked =
      !cfg.enabled || this.intro.active || this.transition || this.hovered || this.paused;

    if (blocked) {
      this.idle.timer = 0;
      this.idle.blend = damp(this.idle.blend, 0, 5, dt);
    } else {
      this.idle.timer += dt;
      const running = this.idle.timer >= cfg.delay;
      // 启动用较慢的阻尼，避免镜头「突然开始转」；停止时收得更快，跟随用户操作
      this.idle.blend = damp(this.idle.blend, running ? 1 : 0, running ? 1 : 5, dt);
    }

    if (this.idle.blend > 0.002) {
      this.rotateAroundTarget(cfg.speed * this.idle.blend * dt);
    }
  }

  /** 绕控制器目标点（太阳）水平旋转相机；只改 x/z，俯仰角与距离都保持不动 */
  rotateAroundTarget(angle) {
    const target = this.controls.target;
    const position = this.camera.position;
    const dx = position.x - target.x;
    const dz = position.z - target.z;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    position.x = target.x + dx * cos - dz * sin;
    position.z = target.z + dx * sin + dz * cos;
  }

  /** 场景 → 残影 → 泛光 + 变形光晕 → 色散 → 输出（r184 用 RenderPipeline，PostProcessing 已废弃） */
  setupPipeline() {
    const fx = CONFIG.postfx;

    // pass() 把整个场景渲染进一张离屏纹理，返回 PassNode
    const scenePass = pass(this.scene, this.camera);
    // getTextureNode() 取出这张纹理对应的节点，可作为后续节点图的输入
    const colorNode = scenePass.getTextureNode();

    // 需要运行时改值的参数统一用 uniform 持有，改 .value 不会触发材质重新编译
    this.fxUniforms = {
      afterImageDamp: uniform(fx.afterImage.damp),
      anamorphicThreshold: uniform(fx.anamorphic.threshold),
      anamorphicScale: uniform(fx.anamorphic.scale),
      chromaticStrength: uniform(fx.chromatic.strength),
      chromaticScale: uniform(fx.chromatic.scale),
    };

    // 1. 残影：作用于原始画面，让公转与镜头移动都留下拖尾；后续效果都基于它继续加工
    this.afterImagePass = afterImage(colorNode, this.fxUniforms.afterImageDamp);
    const trailedNode = this.afterImagePass;

    // 2. 泛光：阈值决定「多亮才发光」，太阳 HDR 亮度远高于阈值所以必发光，行星本体不会糊成雾
    this.bloomPass = bloom(
      trailedNode,
      CONFIG.bloom.strength,
      CONFIG.bloom.radius,
      CONFIG.bloom.threshold
    );

    // 3. 变形宽银幕光晕：只给超过阈值的高光做横向拉丝，是「镜头感」的主要来源
    //    可通过 postfx.anamorphic.enabled 关闭；关闭时不挂载节点，合成链路少一路
    this.anamorphicPass = null;
    if (fx.anamorphic.enabled) {
      this.anamorphicPass = anamorphic(
        trailedNode,
        this.fxUniforms.anamorphicThreshold,
        this.fxUniforms.anamorphicScale,
        fx.anamorphic.samples
      );
      // 半分辨率渲染：拉丝本身是模糊的，降采样几乎无损但省一半采样开销
      this.anamorphicPass.resolutionScale = 0.5;
      this.anamorphicPass.colorNode = vec3(...fx.anamorphic.color);
    }

    // 4. 合成：原图 + 泛光（+ 横向光晕）
    let composite = trailedNode.add(this.bloomPass);
    if (this.anamorphicPass) composite = composite.add(this.anamorphicPass);

    // 5. 色散收尾：从画面中心向外拉出轻微 RGB 分离，模拟镜头边缘色差
    // center 显式传 vec2，避免依赖节点默认值
    this.pipeline = new RenderPipeline(this.renderer);
    this.pipeline.outputNode = chromaticAberration(
      composite,
      this.fxUniforms.chromaticStrength,
      vec2(0.5, 0.5),
      this.fxUniforms.chromaticScale
    );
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
        this.markActivity();
      },
      pointerdown: (event) => {
        this.pressPosition = { x: event.clientX, y: event.clientY };
        this.markActivity();
        // 入场期间任意按下都立刻结束入场，避免用户觉得「点不动、拖不动」
        if (this.intro.active) this.finishIntro();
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
      // 滚轮缩放同样跳过入场
      wheel: () => {
        this.markActivity();
        if (this.intro.active) this.finishIntro();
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
    // passive：不阻止默认滚动，只做「打断入场」的旁路监听
    dom.addEventListener('wheel', this.handlers.wheel, { passive: true });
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

    // 入场镜头优先推进：它决定本帧相机位置
    this.updateIntro(rawDelta);

    // 更新顺序：先推进运动 → 再跑交互过渡 → 再拾取 → 再过渡动画 → 最后出图
    // 把「运动」和「hover 过渡」分成两套 dt：天体运动受暂停/倍速影响，hover 动画始终按真实时间走
    this.planets.forEach((planet) => planet.update(delta));
    // hover 过渡用原始帧间隔，暂停时也能完成动画
    this.planets.forEach((planet) => planet.updateHoverState(rawDelta));
    this.cosmos.update(rawDelta);

    // 入场期间行星还没展开，不参与拾取
    if (!this.intro.active && this.pointerDirty) this.updateHoverPick();
    if (this.hovered) {
      const position = this.hovered.getScreenPosition(this.camera, this.size.width, this.size.height);
      this.callbacks.onHoverMove?.(position);
    }

    this.updateTransition(rawDelta);
    // 空闲时缓慢环绕：必须在 controls.update() 之前改相机位置，改动才会被保留
    this.updateIdle(rawDelta);
    // 入场期间相机由时间轴驱动；OrbitControls.update() 会按 min/maxDistance 把相机夹回，
    // 所以只在入场结束后交还控制权
    if (!this.intro.active) this.controls.update();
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
    // 入场期间行星还没展开，先不响应 hover，避免信息卡指向一个还看不见的球
    if (this.intro.active) return;
    if (this.hovered === body) return;
    // 目录悬停也会走到这里，算作用户活动，重置空闲计时
    this.markActivity();
    this.hovered?.setHover(false);
    this.hovered = body;
    body?.setHover(true);

    if (this.renderer) {
      this.renderer.domElement.style.cursor = body ? (body.data.page ? 'pointer' : 'not-allowed') : 'grab';
    }
    this.callbacks.onHoverChange?.(body ? body.data : null);
  }

  /** 按天体 id 取实例（含恒星），供首页目录做悬停联动与点击跳转 */
  getBodyById(id) {
    if (this.star?.data.id === id) return this.star;
    return this.planets.find((planet) => planet.data.id === id) ?? null;
  }

  /** 点击行星后触发：冻结交互并放大该行星 */
  warpTo(planet) {
    if (!planet || this.transition) return;

    // 目录点击可能发生在入场途中，先把镜头落位再开始放大
    this.finishIntro();
    this.markActivity();
    this.controls.enabled = false;
    this.callbacks.onHoverChange?.(null);

    // getWorldPosition 会把父级（公转枢轴、倾角组）的变换累加进来，得到真正的世界坐标
    const worldPosition = new Vector3();
    planet.anchor.getWorldPosition(worldPosition);
    const distance = this.camera.position.distanceTo(worldPosition);

    planet.warping = true;
    // 恒星没有轨道半径，按整组放大（本体 / 菲涅尔壳 / 日冕一起铺满视野）；
    // 行星沿用原有做法，只放大本体网格
    const isStar = planet.data.category === 'star';
    this.transition = {
      body: planet,
      t: 0,
      scaleTarget: isStar ? 'group' : 'mesh',
      fromScale: isStar ? planet.group.scale.x : planet.currentScale,
      targetScale: isStar ? 9 : Math.min(30, Math.max(4, distance / planet.radius)),
    };
  }

  updateTransition(dt) {
    if (!this.transition) return;
    const transition = this.transition;
    transition.t = Math.min(1, transition.t + dt / CONFIG.transition.zoom);

    const eased = easeInQuad(transition.t);
    // 直接改缩放：行星放大本体，恒星放大整组，两者都会带动其子节点
    const target = transition.scaleTarget === 'group' ? transition.body.group : transition.body.mesh;
    target.scale.setScalar(lerp(transition.fromScale, transition.targetScale, eased));
    // 冲刺时把泛光、横向光晕、残影与色散一起拉高，让画面“吞没”在光里
    // 知识点：这些参数都是 uniform 节点，运行时改 .value 即可，无需重建材质
    const fx = CONFIG.postfx;
    this.bloomPass.strength.value = lerp(CONFIG.bloom.strength, CONFIG.bloom.warpStrength, eased);
    this.fxUniforms.afterImageDamp.value = lerp(fx.afterImage.damp, fx.afterImage.warpDamp, eased);
    this.fxUniforms.chromaticStrength.value = lerp(fx.chromatic.strength, fx.chromatic.warpStrength, eased);
    // 变形光晕关闭时节点不存在，跳过对应参数
    if (this.anamorphicPass) {
      this.fxUniforms.anamorphicScale.value = lerp(fx.anamorphic.scale, fx.anamorphic.scale * 1.8, eased);
    }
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
    // 入场途中点重置：先落位到终点，避免镜头时间轴和重置抢相机
    this.finishIntro();
    this.markActivity();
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
      dom.removeEventListener('wheel', this.handlers.wheel);
      document.removeEventListener('visibilitychange', this.handlers.visibility);
    }

    // 知识点：three 不会自动回收 GPU 资源，geometry / material / texture / 渲染器都要手动 dispose，
    // 否则反复进出页面会持续占用显存
    this.controls?.dispose();
    this.planets.forEach((planet) => planet.dispose());
    this.star?.dispose();
    this.cosmos?.dispose();
    // 后处理节点各自持有离屏纹理，需要逐个释放
    this.bloomPass?.dispose?.();
    this.anamorphicPass?.dispose?.();
    this.afterImagePass?.dispose?.();
    this.pipeline?.dispose?.();
    this.renderer?.dispose();
    dom?.remove();

    Object.values(this.textures || {}).forEach((texture) => texture?.dispose?.());
    this.textures = {};
  }
}
