// 行星大气辉光：菲涅尔外壳，只让边缘发光，中心不糊住星球本体
//
// 知识点：
// 1. 菲涅尔效应 = 视线越贴近球面切向，反射/散射越强。
//    着色器里的写法：rim = pow(1 - dot(法线, 视线方向), 指数)，指数越大光环越窄。
// 2. 外壳球比行星略大、用 FrontSide + 加法混合 + 不写深度：
//    只贡献边缘的一圈光，不会把手伸到星球正中间把它糊白。
// 3. uniform() 创建一个可在 JS 侧实时改值的 shader 变量，改 .value 不会触发材质重新编译。
import { Mesh, SphereGeometry, MeshBasicNodeMaterial, AdditiveBlending, FrontSide, Color } from 'three/webgpu';
import { dot, oneMinus, pow, clamp, vec3, uniform, normalView, positionViewDirection } from 'three/tsl';

export class Atmosphere {
  /**
   * @param {{ radius: number, color?: number|string, intensity?: number, power?: number }} options
   * radius    外壳球半径（调用方传入「本体半径 × scale」）
   * color     大气颜色，通常取行星的主题色
   * intensity 强度系数，hover 时会被 Planet 动态调高
   * power     菲涅尔指数，越大光环越窄
   */
  constructor({ radius, color = 0x4b8fd6, intensity = 0.4, power = 3 }) {
    // Color 构造时已按 sRGB 转工作色彩空间，无需再手动转换
    // （three 默认开启 ColorManagement，十六进制颜色会被转到线性工作空间）
    const linear = new Color(color);

    // 强度用 uniform，方便 hover 时实时提高
    this.baseIntensity = intensity;
    this.intensityUniform = uniform(intensity);

    // 菲涅尔：视线越接近切向越亮
    // normalView / positionViewDirection 都是视图空间下归一化后的向量，所以点积直接可用
    const rim = pow(clamp(oneMinus(dot(normalView, positionViewDirection)), 0, 1), power);

    const material = new MeshBasicNodeMaterial({
      transparent: true,
      // 不写深度：作为覆盖层叠加，避免与行星本体抢深度
      depthWrite: false,
      // 加法混合：颜色叠加而非替换，才有「发光」的感觉
      blending: AdditiveBlending,
      // 只画正面，背面那半圈被行星挡住，省一半像素
      side: FrontSide,
    });
    // colorNode 输出 = 大气颜色 × 菲涅尔强度 × 强度系数
    material.colorNode = vec3(linear.r, linear.g, linear.b).mul(rim).mul(this.intensityUniform);

    this.mesh = new Mesh(new SphereGeometry(radius, 48, 32), material);
  }

  /** 直接使用绝对强度 */
  setIntensity(value) {
    this.intensityUniform.value = value;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
