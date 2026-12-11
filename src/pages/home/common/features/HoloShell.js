// 行星全息壳：hover 时在星球表面浮现经纬网格、球形边缘光与扫描带
//
// ===== 本文件涉及的 three.js / TSL 知识点 =====
// 1. 球面 UV 的 x 绕赤道一圈、y 从南极到北极；用 sin 的零点即可生成等距经纬线，
//    而且 sin 是周期函数，UV 的 0/1 接缝处天然连续，不会出现断线。
// 2. 网格线用「离零点越近越亮」的方式画：abs(sin(k·u)) 在每条线处归零，
//    外面包一层 smoothstep 就得到边缘柔和的细线。
// 3. 加法混合 + 不写深度：只往画面里加光，不会遮住底下的写实贴图。
// 4. 显隐用 uniform 控制，由 Planet 的 hover 阻尼值驱动，避免生硬开关。
import { Mesh, SphereGeometry, MeshBasicNodeMaterial, AdditiveBlending, Color } from 'three/webgpu';
import {
  vec3,
  uniform,
  uv,
  sin,
  abs,
  pow,
  oneMinus,
  dot,
  normalView,
  positionViewDirection,
  clamp,
  smoothstep,
  max,
  fract,
  time,
} from 'three/tsl';

export class HoloShell {
  /**
   * @param {{ radius: number, color?: number|string, meridians?: number, parallels?: number }} options
   * radius    壳体半径（调用方传入「本体半径 × 1.018」）
   * color     全息色，默认青蓝，与行星自身的主题色拉开层次
   * meridians 经线条数
   * parallels 纬线条数
   */
  constructor({ radius, color = 0x6fe3ff, meridians = 8, parallels = 5 }) {
    const linear = new Color(color);
    this.amountUniform = uniform(0);

    const u = uv().x;
    const v = uv().y;

    // 经线 / 纬线：abs(sin) 在每条网格线处归零，越靠近零点越亮
    const lonLine = oneMinus(smoothstep(0.0, 0.45, abs(sin(u.mul(Math.PI * meridians)))));
    const latLine = oneMinus(smoothstep(0.0, 0.45, abs(sin(v.mul(Math.PI * parallels)))));
    const grid = max(lonLine, latLine);

    // 菲涅尔：视线越贴近球面切向越亮，勾出壳体的球形轮廓
    // 指数拉到 3.4，让光只停在边缘一圈，不把行星表面糊成一颗光球
    const fresnel = pow(clamp(oneMinus(dot(normalView, positionViewDirection)), 0, 1), 3.4);

    // 扫描带：一条亮带沿纬度缓慢上下扫过
    const scan = oneMinus(smoothstep(0.0, 0.09, abs(v.sub(fract(time.mul(0.12))))));

    // 网格是主体、边缘光负责轮廓、扫描带只做点缀；总峰值压在泛光阈值附近，避免整球发光
    const glow = grid.mul(0.7).add(fresnel.mul(0.35)).add(scan.mul(0.2));

    const material = new MeshBasicNodeMaterial({
      transparent: true,
      // 不写深度：作为覆盖层叠加，不参与遮挡
      depthWrite: false,
      // 加法混合：颜色叠加而非替换，才有「发光」的观感
      blending: AdditiveBlending,
    });
    material.colorNode = vec3(linear.r, linear.g, linear.b).mul(glow).mul(this.amountUniform);

    this.mesh = new Mesh(new SphereGeometry(radius, 48, 32), material);
    // 平时完全隐藏，连 draw call 都省掉
    this.mesh.visible = false;
  }

  /** 设置显隐强度（0 隐藏、1 完全显现），由 hover 阻尼值驱动 */
  setAmount(value) {
    this.amountUniform.value = value;
    this.mesh.visible = value > 0.002;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
