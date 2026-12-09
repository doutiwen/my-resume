/**
 * 水面平面反射（WebGPU 版）
 *
 * 为什么不用 three 的 Reflector
 *   examples/jsm/objects/Reflector.js 走的是 WebGL 的 WebGLRenderTarget + ShaderMaterial，
 *   在 three/webgpu 的 Node 材质体系下不生效。这里按同一套原理自己实现：
 *     ① 把相机沿水面镜像，得到一台"水下相机"
 *     ② 用斜近裁剪面（oblique near plane）把水面以下的几何裁掉
 *     ③ 把场景渲进一张半分辨率 RenderTarget
 *     ④ 水面着色器用屏幕坐标直接采样这张贴图
 *
 * 为什么按屏幕坐标采样而不是纹理矩阵
 *   反射贴图是用"同投影、镜像机位"渲的整屏图像，
 *   水面片元在屏幕上的位置就是反射应该出现的位置，
 *   所以直接用 screenUV 采样即可；省掉一组 textureMatrix uniform，
 *   也让水面之外的代码不需要感知反射的存在。
 *
 * 精度说明
 *   平面反射假设水面是一个水平面。本项目河道有约 4% 的纵向坡降，
 *   这里取全河平均水位作为镜面高度 —— 上下游端会有米级偏差，
 *   但反射只以菲涅尔权重叠加，肉眼读不出错位。
 *
 * 性能
 *   反射相当于把场景多渲一遍。默认半分辨率、最短 50ms 更新一次，
 *   并且渲染反射时关闭阴影自动更新、隐藏水面自身，避免反馈与双重开销。
 */

import {
  RenderTarget,
  PerspectiveCamera,
  Vector2,
  Vector3,
  Vector4,
  Matrix4,
  Plane,
  LinearFilter,
} from 'three/webgpu';

export class WaterReflection {
  /**
   * @param {object} options
   * @param {object} options.renderer WebGPURenderer
   * @param {object} options.scene
   * @param {object} options.camera
   * @param {number} [options.resolutionScale] 反射贴图相对画布的分辨率比例
   * @param {number} [options.interval] 最小更新间隔（毫秒）
   */
  constructor({ renderer, scene, camera, resolutionScale = 0.5, interval = 50 }) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.resolutionScale = resolutionScale;
    this.interval = interval;

    this.enabled = true;
    this.planeY = 0;
    this.waterObjects = [];
    this.lastUpdate = -Infinity;

    this.target = new RenderTarget(1, 1);
    this.target.texture.minFilter = LinearFilter;
    this.target.texture.magFilter = LinearFilter;
    this.target.texture.generateMipmaps = false;

    this.mirrorCamera = new PerspectiveCamera();
    this.mirrorCamera.matrixAutoUpdate = true;

    // 复用的临时对象，避免每帧分配
    this._planeNormal = new Vector3(0, 1, 0);
    this._planePoint = new Vector3();
    this._cameraPosition = new Vector3();
    this._view = new Vector3();
    this._target = new Vector3();
    this._lookAt = new Vector3();
    this._rotation = new Matrix4();
    this._reflectionPlane = new Plane();
    this._clipPlane = new Vector4();
    this._q = new Vector4();
    this._size = new Vector2();
  }

  get texture() {
    return this.target.texture;
  }

  /** 水面 Mesh 在反射渲染时必须隐藏，否则会自己映自己 */
  setWaterObjects(objects) {
    this.waterObjects = Array.isArray(objects) ? objects : [];
  }

  /** 镜面高度（世界 y） */
  setPlaneY(y) {
    this.planeY = y;
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    this.lastUpdate = -Infinity;
  }

  /** 每帧（或按 interval 节流）更新反射贴图 */
  update() {
    if (!this.enabled || !this.renderer || !this.camera) return;

    const now = performance.now();
    if (now - this.lastUpdate < this.interval) return;
    this.lastUpdate = now;

    this.resizeIfNeeded();
    this.updateMirrorCamera();
    this.renderReflection();
  }

  resizeIfNeeded() {
    this.renderer.getSize(this._size);
    const width = Math.max(1, Math.floor(this._size.x * this.resolutionScale));
    const height = Math.max(1, Math.floor(this._size.y * this.resolutionScale));
    const current = this.target;
    if (current.width !== width || current.height !== height) {
      current.setSize(width, height);
    }
  }

  updateMirrorCamera() {
    const camera = this.camera;
    const mirror = this.mirrorCamera;

    this._planePoint.set(0, this.planeY, 0);
    this._cameraPosition.setFromMatrixPosition(camera.matrixWorld);

    // 镜像后的机位：相机位置沿水面翻折
    this._view
      .subVectors(this._planePoint, this._cameraPosition)
      .reflect(this._planeNormal)
      .negate()
      .add(this._planePoint);

    // 镜像后的注视点：取相机当前朝向，同样翻折
    this._rotation.extractRotation(camera.matrixWorld);
    this._lookAt
      .set(0, 0, -1)
      .applyMatrix4(this._rotation)
      .add(this._cameraPosition);

    this._target
      .subVectors(this._planePoint, this._lookAt)
      .reflect(this._planeNormal)
      .negate()
      .add(this._planePoint);

    mirror.position.copy(this._view);
    mirror.up.set(0, 1, 0).applyMatrix4(this._rotation).reflect(this._planeNormal);
    mirror.lookAt(this._target);
    mirror.near = camera.near;
    mirror.far = camera.far;
    mirror.fov = camera.fov;
    mirror.aspect = camera.aspect;
    mirror.updateMatrixWorld();
    mirror.matrixWorldInverse.copy(mirror.matrixWorld).invert();

    // 投影矩阵先与主相机一致，再用斜裁剪面替换第三行
    mirror.projectionMatrix.copy(camera.projectionMatrix);

    // 斜近裁剪面：把水面以下的几何裁掉（Lengyel 的 oblique near-plane 方法）
    this._reflectionPlane.setFromNormalAndCoplanarPoint(this._planeNormal, this._planePoint);
    this._reflectionPlane.applyMatrix4(mirror.matrixWorldInverse);

    const clipPlane = this._clipPlane.set(
      this._reflectionPlane.normal.x,
      this._reflectionPlane.normal.y,
      this._reflectionPlane.normal.z,
      this._reflectionPlane.constant
    );

    const projection = mirror.projectionMatrix;
    const q = this._q;
    q.x = (Math.sign(clipPlane.x) + projection.elements[8]) / projection.elements[0];
    q.y = (Math.sign(clipPlane.y) + projection.elements[9]) / projection.elements[5];
    q.z = -1.0;
    q.w = (1.0 + projection.elements[10]) / projection.elements[14];

    clipPlane.multiplyScalar(2.0 / clipPlane.dot(q));

    projection.elements[2] = clipPlane.x;
    projection.elements[6] = clipPlane.y;
    projection.elements[10] = clipPlane.z + 1.0 - 0.003;
    projection.elements[14] = clipPlane.w;
  }

  renderReflection() {
    const renderer = this.renderer;

    // 隐藏水面自身，避免"水面映出水面"的反馈
    const visibility = this.waterObjects.map((object) => object.visible);
    for (const object of this.waterObjects) object.visible = false;

    const currentTarget = renderer.getRenderTarget();
    const shadowAutoUpdate = renderer.shadowMap?.autoUpdate;
    if (renderer.shadowMap) renderer.shadowMap.autoUpdate = false;

    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, this.mirrorCamera);
    renderer.setRenderTarget(currentTarget);

    if (renderer.shadowMap) renderer.shadowMap.autoUpdate = shadowAutoUpdate;

    for (let i = 0; i < this.waterObjects.length; i++) {
      this.waterObjects[i].visible = visibility[i];
    }
  }

  dispose() {
    this.target.dispose();
    this.waterObjects = [];
    this.renderer = null;
    this.scene = null;
    this.camera = null;
  }
}
