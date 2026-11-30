// 行星环：把 RingGeometry 的 UV 重映射到半径方向，让一维环带贴图正确铺开
//
// 知识点：
// 1. RingGeometry 默认 UV 是平面投影，环带贴图贴上去会错乱；
//    改用「顶点到圆心的距离」重算 u，等于把贴图沿半径方向拉伸，正是环需要的一维映射。
// 2. DoubleSide：从黄道面上方/下方都能看到环。
// 3. transparent + depthWrite: false：环是半透明薄片，写深度会切断穿过它的天体。
// 4. 用 MeshStandardNodeMaterial 是为了让环也能被太阳光照亮，而不是纯贴图色。
import { RingGeometry, Mesh, MeshStandardNodeMaterial, DoubleSide, Vector3 } from 'three/webgpu';

export class RingSystem {
  /**
   * @param {{ inner: number, outer: number, map: import('three/webgpu').Texture, opacity?: number, segments?: number }} options
   * inner/outer 内外半径（调用方已乘过行星半径）
   * map         环带贴图，u 方向沿半径铺开
   * opacity     整体透明度
   * segments    环向分段数，越高圆弧越平滑
   */
  constructor({ inner, outer, map, opacity = 1, segments = 192 }) {
    const geometry = new RingGeometry(inner, outer, segments, 1);
    const position = geometry.attributes.position;
    const uv = geometry.attributes.uv;
    const vertex = new Vector3();

    // 默认 UV 对环带不友好，这里改成 u = 半径进度
    for (let i = 0; i < position.count; i += 1) {
      vertex.fromBufferAttribute(position, i);
      const t = (vertex.length() - inner) / (outer - inner);
      uv.setXY(i, t, 0.5);
    }
    uv.needsUpdate = true;

    const material = new MeshStandardNodeMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      roughness: 1,
      metalness: 0,
      opacity,
    });
    material.map = map;

    this.mesh = new Mesh(geometry, material);
    // 环平面与行星赤道面平行
    this.mesh.rotation.x = -Math.PI / 2;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
