// 天体基类：统一管理分组、拾取、hover 过渡与销毁
//
// ===== 本文件涉及的 three.js 知识点 =====
// 1. Object3D/Group 是场景图的节点，父子关系会串联变换矩阵（本地 → 世界）。
// 2. 拾取球技巧：material.visible = false 只影响渲染，不影响 Raycaster——
//    射线检测用的是几何体 + 世界矩阵，因此可以「看不见但点得中」。
// 3. Vector3.project(camera) 把世界坐标投影到 NDC（[-1,1]），再换算成屏幕像素，用于 UI 跟随。
import { Group, Mesh, SphereGeometry, MeshBasicMaterial, Vector3 } from 'three/webgpu';
import { damp } from '../utils/math.js';

// 复用的临时向量，避免每帧 new Vector3 造成 GC 抖动
const tempWorld = new Vector3();
const tempProjected = new Vector3();

export class CelestialBody {
  constructor(data, ctx) {
    this.data = data;
    // ctx: { scene, camera, renderer, textures }
    this.ctx = ctx;
    this.group = new Group();
    this.group.name = data.id;
    // anchor 表示天体中心，默认就是 group，行星会替换为随公转移动的节点
    this.anchor = this.group;
    this.mesh = null;
    this.pickMesh = null;
    this.hovered = false;
    this.warping = false;
    // 公转速度系数：hover 时平滑降到 0
    this.speedFactor = 1;
    this.targetSpeedFactor = 1;
    this.hoverScale = data.hoverScale ?? 1.12;
    this.currentScale = 1;
    // 入场展开进度：0 隐藏、1 完整；默认 1，未启用入场时不影响画面
    this.introAmount = 1;
  }

  /** 子类实现：构建 3D 内容 */
  build() {}

  /** 子类实现：每帧更新，dt 已乘过时间倍速 */
  update() {}

  /**
   * 入场展开：缩放整组，让行星与轨道像从太阳位置「长」出来
   * amount 0 时隐藏（避免缩成一点仍在渲染），1 时恢复原样
   */
  setIntro(amount) {
    this.introAmount = amount;
    this.group.visible = amount > 0.001;
    this.group.scale.setScalar(Math.max(amount, 0.001));
  }

  /**
   * 创建不可见的放大拾取球
   * 小行星本体只有几个像素，直接射线检测几乎点不中
   */
  createPickTarget(radius) {
    const material = new MeshBasicMaterial({ depthWrite: false });
    // 材质不可见只影响渲染，射线检测仍然有效
    material.visible = false;
    material.colorWrite = false;
    // 分段数给到最低即可：它不参与渲染，只为射线提供包围几何
    const mesh = new Mesh(new SphereGeometry(radius, 12, 8), material);
    // 把天体实例挂在 userData 上，命中后能直接取回业务对象
    mesh.userData.body = this;
    this.pickMesh = mesh;
    return mesh;
  }

  /** hover 缩放与公转降速的平滑过渡（用原始 dt，暂停时也要跑完动画） */
  updateHoverState(dt) {
    // 指数阻尼：与帧率无关，接近目标值时自动变慢，比线性 lerp 更自然
    this.speedFactor = damp(this.speedFactor, this.targetSpeedFactor, 8, dt);
    const targetScale = this.hovered ? this.hoverScale : 1;
    this.currentScale = damp(this.currentScale, targetScale, 10, dt);
    // 跳转动画期间由 SolarSystem 接管缩放，这里不要再覆盖
    if (this.mesh && !this.warping) this.mesh.scale.setScalar(this.currentScale);
  }

  setHover(value) {
    if (this.hovered === value) return;
    this.hovered = value;
    this.targetSpeedFactor = value ? 0 : 1;
  }

  /** 世界坐标投影到屏幕像素坐标，供悬浮信息卡定位 */
  getScreenPosition(camera, width, height) {
    // getWorldPosition 会把父级链上的变换算进来
    this.anchor.getWorldPosition(tempWorld);
    // project 内部做「世界 → 视图 → 裁剪 → 透视除法」，得到 NDC
    tempProjected.copy(tempWorld).project(camera);
    return {
      // NDC x∈[-1,1] 和 y∈[-1,1] 映射到像素；y 轴要翻转（NDC 向上为正，屏幕向下为正）
      x: (tempProjected.x * 0.5 + 0.5) * width,
      y: (-tempProjected.y * 0.5 + 0.5) * height,
      // z > 1 说明投影到相机后方，此时不该显示信息卡
      behind: tempProjected.z > 1,
    };
  }

  dispose() {
    // 知识点：three 不托管 GPU 资源，必须手动释放几何体与材质；贴图由 SolarSystem 统一处理
    this.group.traverse((object) => {
      if (object.geometry) object.geometry.dispose();
      const material = object.material;
      if (Array.isArray(material)) material.forEach((item) => item.dispose());
      else if (material) material.dispose();
    });
    this.group.removeFromParent();
  }
}
