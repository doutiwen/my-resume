// 太阳日冕：始终面向相机的贴片，用极坐标噪声生成放射状光芒
//
// ===== 本文件涉及的 three.js / TSL 知识点 =====
// 1. Sprite 是始终朝向相机的公告板，做日冕这类「永远正对镜头」的贴片最省事。
// 2. 用 atan 求出极角后，把 (cosθ, sinθ) 当噪声采样域，噪声在圆周上是连续的，
//    不会出现角度接缝；如果直接拿 θ 本身当采样坐标，会在 -π/π 处裂开一条缝。
// 3. 射线强度 = 角度噪声的峰值 × 径向衰减，再用 pow 收紧，只有噪声高峰处才亮。
// 4. 加法混合 + 保留深度测试：太阳本体会挡掉贴片中心那部分，射线自然从球面外开始。
import { Sprite, SpriteNodeMaterial, AdditiveBlending, Color } from 'three/webgpu';
import {
  uv,
  vec2,
  vec3,
  vec4,
  time,
  mx_noise_float,
  atan,
  cos,
  sin,
  length,
  pow,
  clamp,
  oneMinus,
  smoothstep,
  mix,
} from 'three/tsl';

export class Corona {
  /**
   * @param {{ radius: number, scale?: number, colorInner?: number|string, colorOuter?: number|string, introUniform: any }} options
   * radius       太阳本体半径，贴片尺寸按它换算
   * scale        贴片尺寸相对半径的倍数
   * colorInner   靠近日面的颜色（偏白）
   * colorOuter   外缘的颜色（偏橙）
   * introUniform 与太阳共用的入场点亮系数
   */
  constructor({ radius, scale = 7.2, colorInner = 0xfff3d6, colorOuter = 0xff8a2a, introUniform }) {
    const inner = new Color(colorInner);
    const outer = new Color(colorOuter);

    // 以贴片中心为原点的归一化半径：0 在中心，1 在贴片圆边上
    const centered = uv().sub(0.5);
    const r = length(centered).mul(2);
    const angle = atan(centered.y, centered.x);
    const dir = vec2(cos(angle), sin(angle));

    // 两层角度噪声：低频给大块柔光、高频只留一点细节；高频占比压到 0.24，避免画面「扎」
    const n1 = mx_noise_float(vec3(dir.x.mul(3.2), dir.y.mul(3.2), time.mul(0.04)));
    const n2 = mx_noise_float(vec3(dir.x.mul(7.5), dir.y.mul(7.5), time.mul(0.065)));
    const noise = clamp(n1.mul(0.76).add(n2.mul(0.24)).mul(0.5).add(0.5), 0, 1);

    // pow 指数压低：射线边缘从「针状」变成「雾状」，相邻射线之间过渡更连续
    const rays = pow(noise, 1.9);
    // 径向衰减：越靠外越暗
    const falloff = pow(clamp(oneMinus(clamp(r, 0, 1)), 0, 1), 1.7);
    // 圆形裁切：过渡带从 0.65 就开始淡出，外缘不会出现一圈生硬的边界
    const shape = oneMinus(smoothstep(0.65, 1.0, r));

    // 对比降低后整体亮度会上升，系数同步下调，保持总能量接近原来的柔和版
    const intensity = rays.mul(falloff).mul(shape).mul(1.15);
    // 色温：靠近日面偏白，向外过渡到橙
    const tint = mix(
      vec3(inner.r, inner.g, inner.b),
      vec3(outer.r, outer.g, outer.b),
      clamp(r, 0, 1)
    );

    const material = new SpriteNodeMaterial({
      transparent: true,
      // 不写深度：只往画面里加光，不参与遮挡
      depthWrite: false,
      // 加法混合：叠加而非替换，才有「发光」的观感
      blending: AdditiveBlending,
    });
    // rgb 用色温、alpha 用强度：加法混合下最终贡献就是 rgb × alpha
    material.colorNode = vec4(tint, intensity).mul(introUniform);

    this.mesh = new Sprite(material);
    const size = radius * scale;
    this.mesh.scale.set(size, size, 1);
  }

  dispose() {
    // Sprite 的 geometry 是 three 内部共享的单例，只释放自己的材质
    this.mesh.material.dispose();
  }
}
