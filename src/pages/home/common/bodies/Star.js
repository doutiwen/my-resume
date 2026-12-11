// 恒星（太阳）：本体 HDR 自发光 + 日面扰动 + 菲涅尔外壳 + 光晕精灵 + 点光源
//
// ===== 本文件涉及的 three.js / TSL 知识点 =====
// 1. MeshBasicNodeMaterial 是 unlit 材质：不受光照影响，颜色直接输出，适合太阳这类自发光体。
// 2. 颜色值允许大于 1（HDR）。泛光按「亮度是否超过阈值」决定发光，
//    所以太阳本体刻意乘到 1.9，才会成为画面里唯一的大面积光源。
// 3. 菲涅尔（Fresnel）：视线与法线夹角越大（越靠球体边缘）越亮，
//    公式化的写法就是 pow(1 - dot(法线, 视线方向), 指数)，用来做大气与边缘光。
// 4. Sprite + SpriteNodeMaterial 是始终朝向相机的公告板，适合做柔光光晕，不用自己算朝向。
import {
  Mesh,
  SphereGeometry,
  MeshBasicNodeMaterial,
  Sprite,
  SpriteNodeMaterial,
  CanvasTexture,
  PointLight,
  AdditiveBlending,
  SRGBColorSpace,
} from 'three/webgpu';
import {
  texture,
  time,
  mx_noise_float,
  positionLocal,
  // 视图空间法线与视线方向，二者都是归一化向量，点积即可判断「正对还是边缘」
  normalView,
  positionViewDirection,
  dot,
  oneMinus,
  pow,
  clamp,
  vec3,
  uniform,
} from 'three/tsl';
import { CelestialBody } from './CelestialBody.js';
import { Corona } from '../features/Corona.js';

/** 用 Canvas 现画一张径向渐变光晕，避免额外下载素材 */
function createGlowTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx2d = canvas.getContext('2d');
  // 径向渐变：中心最亮、向外快速衰减到全透明
  const gradient = ctx2d.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, 'rgba(255, 244, 214, 0.85)');
  gradient.addColorStop(0.16, 'rgba(255, 198, 112, 0.5)');
  gradient.addColorStop(0.42, 'rgba(255, 142, 52, 0.16)');
  gradient.addColorStop(1, 'rgba(255, 120, 30, 0)');
  ctx2d.fillStyle = gradient;
  ctx2d.fillRect(0, 0, size, size);

  // CanvasTexture 直接把 canvas 当贴图用；颜色贴图要声明 sRGB，渲染器才会正确解码
  const canvasTexture = new CanvasTexture(canvas);
  canvasTexture.colorSpace = SRGBColorSpace;
  return canvasTexture;
}

export class Star extends CelestialBody {
  build() {
    const radius = this.data.display.radius;
    const sunTexture = this.ctx.textures[this.data.textures.surface];
    // 入场点亮系数：0 全黑、1 正常，太阳的每一层自发光都乘它，避免出现「球体已亮但光晕没亮」
    this.introUniform = uniform(0);

    // 1. 本体：HDR 自发光，给泛光提供能量
    // texture(贴图).rgb 得到颜色节点；贴图缺失时退回纯色，保证材质依然可编译
    const baseColor = sunTexture ? texture(sunTexture).rgb : vec3(1.0, 0.62, 0.24);
    // 用模型空间坐标 + 时间做两层噪声，模拟日面缓慢翻涌（不修改贴图本身）
    const noiseA = mx_noise_float(positionLocal.mul(0.45).add(time.mul(0.03)));
    const noiseB = mx_noise_float(positionLocal.mul(1.6).sub(time.mul(0.05)));
    // clamp 防止噪声负值把颜色压成负色
    const flicker = clamp(noiseA.add(noiseB.mul(0.5)).mul(0.55).add(0.85), 0.55, 1.3);

    const surfaceMaterial = new MeshBasicNodeMaterial();
    // HDR 亮度刻意拉到 3.2：既让日面纹理不被泛光吃掉，也让它明显高于星点最大亮度，
    // 变形宽银幕光晕的阈值才能把太阳和星星区分开
    surfaceMaterial.colorNode = baseColor.mul(flicker).mul(3.2).mul(this.introUniform);

    // 分段数越高球面越圆滑：太阳是画面主角，给到 96×64
    this.mesh = new Mesh(new SphereGeometry(radius, 96, 64), surfaceMaterial);
    this.mesh.name = 'sun-surface';
    this.group.add(this.mesh);

    // 2. 菲涅尔外壳：让边缘出现毛边光
    // dot(法线, 视线) 在正对相机处≈1、边缘处≈0，所以 1-dot 在边缘最大
    const rim = pow(clamp(oneMinus(dot(normalView, positionViewDirection)), 0, 1), 2.6);
    const shellMaterial = new MeshBasicNodeMaterial({
      transparent: true,
      // 光晕不写深度，避免挡住后面的行星
      depthWrite: false,
      blending: AdditiveBlending,
    });
    shellMaterial.colorNode = vec3(1.0, 0.5, 0.16).mul(rim).mul(1.5).mul(this.introUniform);

    this.shell = new Mesh(new SphereGeometry(radius * 1.14, 64, 48), shellMaterial);
    this.group.add(this.shell);

    // 3. 光晕精灵：补足泛光覆盖不到的大范围柔光
    const glowTexture = createGlowTexture();
    const spriteMaterial = new SpriteNodeMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    // 直接把渐变贴图当颜色输出，alpha 来自贴图本身
    spriteMaterial.colorNode = texture(glowTexture).mul(this.introUniform);

    this.glow = new Sprite(spriteMaterial);
    // 光晕不压过横向拉丝，给变形光晕留出可见空间
    this.glow.scale.set(radius * 4.6, radius * 4.6, 1);
    this.group.add(this.glow);

    // 5. 日冕：放射状光芒，比单纯的圆形光晕更像一颗恒星
    this.corona = new Corona({ radius, scale: 7.8, introUniform: this.introUniform });
    this.group.add(this.corona.mesh);

    // 6. 点光源：decay 设为 0，否则远处行星会黑成剪影
    // 构造参数：颜色、强度、影响距离（0=无限）、衰减指数（0=不衰减，非物理但可控）
    this.baseLightIntensity = 3.2;
    this.light = new PointLight(0xfff1d6, this.baseLightIntensity, 0, 0);
    this.group.add(this.light);
  }

  /**
   * 太阳不参与缩放展开（光源缩小会让行星莫名其妙被照亮），改为整体点亮
   * 本体 / 菲涅尔壳 / 光晕 / 点光源统一跟随同一个系数
   */
  setIntro(amount) {
    this.introAmount = amount;
    this.group.visible = amount > 0.001;
    this.introUniform.value = amount;
    this.light.intensity = this.baseLightIntensity * amount;
  }
}
