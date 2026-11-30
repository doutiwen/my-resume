// 云层：用云图亮度当透明度，叠在地表球外侧独立自转
//
// 知识点：
// 1. JPG 没有 alpha 通道，所以把云图（白底黑背景）的红色通道当作透明度使用。
// 2. 输出 vec4(颜色, alpha) 并开启 transparent，黑色区域 alpha≈0 自然消失。
// 3. 云层与地表是两个独立 Mesh，各自旋转，互不影响（比在同一个 shader 里混合更易调）。
// 4. 外层球半径略大（1.015 倍），可避免与地表共面导致 z-fighting 闪烁。
import { Mesh, SphereGeometry, MeshBasicNodeMaterial } from 'three/webgpu';
import { texture, vec4, vec3 } from 'three/tsl';

export class CloudLayer {
  /**
   * @param {{ radius: number, map: import('three/webgpu').Texture, opacity?: number, spin?: number }} options
   * radius  云层球半径（本体 × 1.015，略大避免 z-fighting）
   * map     云图（白底黑背景），亮度当透明度用
   * opacity 云的最大不透明度
   * spin    独立自转角速度（rad/s），一般比地表略快
   */
  constructor({ radius, map, opacity = 0.75, spin = 0.03 }) {
    // texture() 采样贴图；.r 取红色通道作为灰度遮罩
    const cloud = texture(map);
    const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    // 云图是白底黑背景，取红色通道作为透明度，黑色部分自然透明
    material.colorNode = vec4(vec3(1.0), cloud.r.mul(opacity));

    this.mesh = new Mesh(new SphereGeometry(radius, 64, 48), material);
    this.spin = spin;
  }

  update(dt) {
    this.mesh.rotation.y += this.spin * dt;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
