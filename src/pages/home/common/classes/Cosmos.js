// 宇宙背景：银河背景球 + 三层星点 + 噪声星云
//
// ===== 本文件涉及的 three.js / TSL 知识点 =====
// 1. 背景球用 BackSide：相机在球体内部，看到的是球的内表面。
// 2. depthWrite: false + 负的 renderOrder：背景先画且不写深度，不会挡住后面的天体。
// 3. TSL（Three Shading Language）用 JS 函数拼着色器：colorNode 接收一个节点表达式树，
//    由 three 在编译期翻译成 WGSL（WebGPU）或 GLSL（WebGL），业务层不用写 shader 字符串。
// 4. WebGPU 的点图元固定为 1 像素，PointsNodeMaterial 的 sizeNode 在 WebGPU 下无效；
//    所以星星的「大小差异」用 HDR 亮度 + 泛光来表现，而不是改点尺寸。
import {
  Group,
  Mesh,
  SphereGeometry,
  MeshBasicNodeMaterial,
  Points,
  BufferGeometry,
  BufferAttribute,
  PointsNodeMaterial,
  AdditiveBlending,
  BackSide,
} from 'three/webgpu';
import {
  // 自定义顶点属性节点：把 geometry 上的 aColor / aPhase 接进着色器
  attribute,
  // TSL 全局时间节点，每帧自动更新，用于做动画
  time,
  sin,
  // 采样纹理；三个重载参数分别是贴图、uv、层级
  texture,
  vec3,
  // MaterialX 风格的三维噪声，直接吃 vec3 坐标
  mx_noise_float,
  smoothstep,
  mix,
  // 顶点在「模型空间」的坐标，这里当作噪声采样域，球面采样天然无接缝
  positionLocal,
  uniform,
} from 'three/tsl';
import { CONFIG } from '../config.js';

// 星点色温：白、冷蓝、暖黄
const STAR_TINTS = [
  [1.0, 1.0, 1.0],
  [0.72, 0.84, 1.0],
  [1.0, 0.92, 0.76],
  [0.86, 0.92, 1.0],
];

export class Cosmos {
  constructor(ctx) {
    this.ctx = ctx;
    this.group = new Group();
    this.group.name = 'cosmos';
    // 入场点亮系数：0 全黑、1 正常；背景球与星点共用，开场时从纯黑里浮出来
    this.introUniform = uniform(0);
  }

  build() {
    this.buildBackdrop();
    this.buildStars();
  }

  /** 入场点亮：0 全黑、1 完整星空 */
  setIntro(amount) {
    this.introUniform.value = amount;
  }

  /** 银河背景球：调暗贴图，再叠一层噪声星云 */
  buildBackdrop() {
    const milkyway = this.ctx.textures.milkyway;
    // texture(...).rgb 返回 vec3 节点；贴图缺失时用常量颜色兜底，材质不会报错
    const baseColor = milkyway ? texture(milkyway).rgb : vec3(0.02, 0.03, 0.06);

    // 两层噪声混出星云色块，随视角转动会有轻微变化
    // 知识点：噪声频率（mul 的系数）越小色块越大；两层不同频率叠加能避免明显的重复感
    const noiseA = mx_noise_float(positionLocal.mul(0.0012));
    const noiseB = mx_noise_float(positionLocal.mul(0.0035).add(vec3(13.0, 7.0, 3.0)));
    // 噪声取值约 [-1,1]，先 *0.5+0.5 映射到 [0,1] 再相乘，最后用 smoothstep 收紧过渡边缘
    const mask = smoothstep(
      0.2,
      1.0,
      noiseA.mul(0.5).add(0.5).mul(noiseB.mul(0.5).add(0.5))
    );
    // mix(a, b, t) 等价于 GLSL 的 mix，用噪声在两种星云色之间插值
    const tint = mix(vec3(0.06, 0.04, 0.16), vec3(0.03, 0.1, 0.15), noiseB.mul(0.5).add(0.5));

    // MeshBasicNodeMaterial 不受光照影响（unlit），适合背景这类自发光内容
    const material = new MeshBasicNodeMaterial({ side: BackSide, depthWrite: false });
    // 系数 0.42 把银河贴图压暗，避免抢过太阳与行星
    material.colorNode = baseColor.mul(0.42).add(tint.mul(mask)).mul(this.introUniform);

    this.backdrop = new Mesh(new SphereGeometry(CONFIG.backdropRadius, 48, 32), material);
    // 先于其他物体绘制，保证是「最底层」
    this.backdrop.renderOrder = -10;
    // 背景球始终跟随相机，不需要视锥剔除，关掉可省一次包围球计算
    this.backdrop.frustumCulled = false;
    this.group.add(this.backdrop);
  }

  /** 星点：一次 draw call，亮度走 HDR 交给泛光发光 */
  buildStars() {
    const layers = CONFIG.stars;
    const total = layers.reduce((sum, layer) => sum + layer.count, 0);

    // 知识点：BufferGeometry 用 TypedArray 存顶点数据，最终会直接上传到 GPU 缓冲
    const positions = new Float32Array(total * 3);
    const colors = new Float32Array(total * 3);
    const phases = new Float32Array(total);

    let index = 0;
    layers.forEach((layer) => {
      for (let i = 0; i < layer.count; i += 1) {
        // 球面均匀分布：先在 [-1,1] 取 y，再按 sqrt(1-y²) 求对应圆半径，避免两极堆积
        const u = Math.random() * 2 - 1;
        const theta = Math.random() * Math.PI * 2;
        const s = Math.sqrt(1 - u * u);
        const radius = layer.radiusMin + Math.random() * (layer.radiusMax - layer.radiusMin);

        positions[index * 3] = s * Math.cos(theta) * radius;
        positions[index * 3 + 1] = u * radius;
        positions[index * 3 + 2] = s * Math.sin(theta) * radius;

        const tint = STAR_TINTS[Math.floor(Math.random() * STAR_TINTS.length)];
        const brightness = layer.brightnessMin + Math.random() * (layer.brightnessMax - layer.brightnessMin);
        // 亮度允许超过 1（HDR），超过泛光阈值的星点才会「发光」
        colors[index * 3] = tint[0] * brightness;
        colors[index * 3 + 1] = tint[1] * brightness;
        colors[index * 3 + 2] = tint[2] * brightness;

        phases[index] = Math.random() * Math.PI * 2;
        index += 1;
      }
    });

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    // 自定义属性：aColor 逐点颜色、aPhase 逐点闪烁相位
    geometry.setAttribute('aColor', new BufferAttribute(colors, 3));
    geometry.setAttribute('aPhase', new BufferAttribute(phases, 1));

    const colorAttr = attribute('aColor', 'vec3');
    const phaseAttr = attribute('aPhase', 'float');
    // 逐点相位闪烁，只改亮度不改透明度，避免整屏忽明忽暗
    const twinkle = sin(time.mul(1.4).add(phaseAttr)).mul(0.22).add(0.92);

    const material = new PointsNodeMaterial({
      transparent: true,
      // 星星不该写深度，否则会互相遮挡出「黑点」
      depthWrite: false,
      // 加法混合：颜色叠加到背景上，越叠越亮，适合星点与光晕
      blending: AdditiveBlending,
      size: 2,
      sizeAttenuation: true,
    });
    material.colorNode = colorAttr.mul(twinkle).mul(this.introUniform);

    this.stars = new Points(geometry, material);
    this.stars.frustumCulled = false;
    this.group.add(this.stars);
  }

  update(dt) {
    // 背景与星点跟随相机移动，形成“无限远”的错觉
    const camera = this.ctx.camera;
    this.backdrop.position.copy(camera.position);
    this.stars.position.copy(camera.position);
    // 星空整体缓慢自转
    this.stars.rotation.y += dt * 0.004;
  }

  dispose() {
    // 知识点：递归遍历整棵子树，逐个释放 geometry / material（贴图由 SolarSystem 统一释放）
    this.group.traverse((object) => {
      if (object.geometry) object.geometry.dispose();
      if (object.material) object.material.dispose();
    });
    this.group.removeFromParent();
  }
}
