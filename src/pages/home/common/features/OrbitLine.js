// 轨道线：一圈淡淡的圆环，hover 时提亮
//
// 知识点：
// 1. WebGPU 后端的图元只支持 line-list / line-strip，不支持 LineLoop，
//    所以这里用 Line + 手动闭合首尾顶点（多存一个点即可）。
// 2. LineBasicNodeMaterial 的透明度用 opacityNode + uniform 控制：
//    运行时直接改 material.opacity 不一定能刷新到已编译的着色器。
// 3. 线段宽度在多数 GPU 上固定为 1px（linewidth 基本失效），靠颜色与透明度营造存在感。
import { BufferGeometry, BufferAttribute, Line, LineBasicNodeMaterial, Color } from 'three/webgpu';
import { vec3, uniform } from 'three/tsl';
import { damp } from '../utils/math.js';

export class OrbitLine {
  /**
   * @param {{ radius: number, color?: number|string, opacity?: number, segments?: number }} options
   * radius   轨道半径（等于行星公转半径）
   * color    线条颜色，通常取行星主题色
   * opacity  基础透明度，hover 时会被 Planet 调高
   * segments 分段数，160 段在常见缩放下已经足够圆
   */
  constructor({ radius, color = 0x6688aa, opacity = 0.22, segments = 160 }) {
    // WebGPU 后端不支持 LineLoop，改用 Line 并手动闭合首尾
    const positions = new Float32Array((segments + 1) * 3);
    for (let i = 0; i <= segments; i += 1) {
      const angle = (i / segments) * Math.PI * 2;
      positions[i * 3] = Math.cos(angle) * radius;
      positions[i * 3 + 1] = 0;
      positions[i * 3 + 2] = Math.sin(angle) * radius;
    }

    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));

    // Color 构造时已按 sRGB 转工作色彩空间，无需再手动转换
    const linear = new Color(color);
    this.opacityUniform = uniform(opacity);
    this.baseOpacity = opacity;
    this.targetOpacity = opacity;

    const material = new LineBasicNodeMaterial({ transparent: true, depthWrite: false });
    material.colorNode = vec3(linear.r, linear.g, linear.b);
    // 用 uniform 控制透明度，避免运行时改材质属性不生效
    material.opacityNode = this.opacityUniform;

    this.mesh = new Line(geometry, material);
    this.mesh.frustumCulled = false;
  }

  /** 设置目标透明度（hover 提亮用） */
  setOpacity(value) {
    this.targetOpacity = value;
  }

  /** 每帧向目标透明度平滑过渡 */
  update(dt) {
    this.opacityUniform.value = damp(this.opacityUniform.value, this.targetOpacity, 6, dt);
  }

  setVisible(visible) {
    this.mesh.visible = visible;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
