// 轨道：程序化流动能量光带
//
// ===== 本文件涉及的 three.js / TSL 知识点 =====
// 1. WebGPU 后端的线宽固定 1px（linewidth 基本失效），所以不再用 Line，
//    改用 RingGeometry 造一条「有宽度」的平面环带，粗细与软边都可控。
// 2. 环带在几何阶段 rotateX(-90°) 摆到 XZ 平面，模型空间的 xz 分量可直接求出极角。
// 3. atan(z, x) 的两参形式等价于 atan2，把环带参数化成 0~1 的周长坐标；
//    再叠一个随时间推进的相位 uniform，就是沿轨道流动的亮段。
// 4. 径向用 smoothstep 做内外软边：光带中心亮、两侧淡出，避免生硬的锯齿边缘。
import { RingGeometry, Mesh, MeshBasicNodeMaterial, AdditiveBlending, DoubleSide, Color } from 'three/webgpu';
import {
  vec3,
  uniform,
  positionLocal,
  atan,
  length,
  smoothstep,
  oneMinus,
  fract,
  mix,
} from 'three/tsl';
import { CONFIG } from '../config.js';
import { damp, lerp } from '../utils/math.js';

export class OrbitLine {
  /**
   * @param {{ radius: number, color?: number|string, opacity?: number, segments?: number }} options
   * radius   轨道半径（等于行星公转半径）
   * color    光带颜色，通常取行星主题色
   * opacity  基础亮度，hover 时会被 Planet 调高
   * segments 环向分段数，决定圆弧平滑度
   */
  constructor({ radius, color = 0x6688aa, opacity = 0.12, segments = 256 }) {
    const flow = CONFIG.orbit;
    // 细窄光带：带宽只占轨道半径的千分之几，靠泛光向外扩散出现「光」的厚度
    const halfWidth = 0.06 + radius * 0.0035;
    const inner = radius - halfWidth;
    const outer = radius + halfWidth;

    // RingGeometry 默认在 XY 平面，绕 X 轴 -90° 摆到 XZ 平面（行星公转平面）
    const geometry = new RingGeometry(inner, outer, segments, 1);
    geometry.rotateX(-Math.PI / 2);

    // Color 构造时已按 sRGB 转到线性工作空间
    const linear = new Color(color);

    this.baseOpacity = opacity;
    this.targetOpacity = opacity;
    this.opacityUniform = uniform(opacity);
    this.energyUniform = uniform(0);
    // 流光相位在 JS 侧累积，速度变化时不会出现位置突跳
    this.phaseUniform = uniform(0);
    this.speed = flow.flowSpeed;

    // 周长坐标：0~1 表示绕轨道一整圈
    const angle = atan(positionLocal.z, positionLocal.x);
    const along = angle.div(Math.PI * 2).add(0.5);

    // 流动亮段：段数取整保证接缝处 fract 连续，不会出现断点
    const cycle = fract(along.mul(flow.flowSegments).sub(this.phaseUniform));
    // 彗尾形状：头部快速升起、尾部缓慢淡出，其余区间归零
    const pulse = smoothstep(0, 0.02, cycle).mul(oneMinus(smoothstep(0.02, 0.2, cycle)));

    // 径向软边：内外边缘各留一段过渡带
    const radial = length(positionLocal.xz);
    const soft = halfWidth * 0.55;
    const edge = smoothstep(inner, inner + soft, radial).mul(
      oneMinus(smoothstep(outer - soft, outer, radial))
    );

    // 亮度 = 底光 + 流光；底光只勾出轨道轮廓，流光峰值会超过泛光阈值形成光团
    const glow = this.opacityUniform.add(pulse.mul(mix(1.2, 2.4, this.energyUniform)));

    const material = new MeshBasicNodeMaterial({
      transparent: true,
      depthWrite: false,
      // 加法混合：光带叠加在背景上而不是盖住它，才有「发光」的观感
      blending: AdditiveBlending,
      // 相机始终在黄道面上方，但双面渲染能避免俯仰到极限时环带整条消失
      side: DoubleSide,
    });
    material.colorNode = vec3(linear.r, linear.g, linear.b).mul(glow).mul(edge);

    this.mesh = new Mesh(geometry, material);
    // 环带覆盖范围大且始终在视野内，跳过视锥剔除
    this.mesh.frustumCulled = false;
  }

  /** 设置目标亮度（hover 提亮用） */
  setOpacity(value) {
    this.targetOpacity = value;
  }

  /** 设置能量强度（0 常态、1 悬停），同时影响流光亮度与流速 */
  setEnergy(value) {
    this.energyUniform.value = value;
  }

  /** 每帧推进：亮度阻尼 + 相位累积 */
  update(dt) {
    this.opacityUniform.value = damp(this.opacityUniform.value, this.targetOpacity, 6, dt);

    const flow = CONFIG.orbit;
    const targetSpeed = lerp(flow.flowSpeed, flow.hoverSpeed, this.energyUniform.value);
    this.speed = damp(this.speed, targetSpeed, 4, dt);
    // 取模保持在 [0,1)，长时间运行也不会丢精度
    this.phaseUniform.value = (this.phaseUniform.value + this.speed * dt) % 1;
  }

  setVisible(visible) {
    this.mesh.visible = visible;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
