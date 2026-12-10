/**
 * 路灯渲染（单个 InstancedMesh）
 *
 * 为什么把灯杆、灯臂、灯头合成一个几何体
 *   它们是同一个刚体，永远一起出现、一起旋转。合成一个几何体后
 *   全城路灯只占 1 个 drawcall；拆成三个批次虽然可以分别换材质，
 *   但灯杆与灯头的颜色差异在远景里根本看不出来，不值得多花两次调用。
 *
 * 尺寸与缩放
 *   几何按 8m 杆高建模，实例只沿 Y 轴缩放（height / 8）。
 *   这样灯臂的"伸出长度"保持 1.7m 不变 —— 如果整体等比缩放，
 *   5m 的支路路灯会伸出 1.06m、9m 的主干路路灯伸出 1.9m，
 *   灯头相对车道的位置就全乱了。沿 Y 缩放对细杆的截面几乎没有影响。
 *
 * 朝向
 *   几何的灯臂沿 +X 建模，实例绕 Y 旋转后指向道路中心，
 *   旋转角由生成层按"法线朝内"算好，渲染层直接用。
 *
 * 双轨说明
 *   权宜：合并刚体 + 固定深灰金属材质
 *   真实做法：按灯具型号加载灯杆与灯具模型，夜间开启自发光与光锥，
 *     并用光斑贴花模拟路面照度
 */

import {
  Group,
  InstancedMesh,
  MeshStandardNodeMaterial,
  Object3D,
  BufferAttribute,
  Color,
  CylinderGeometry,
  BoxGeometry,
} from 'three/webgpu';
import { attribute, uniform, vec3 } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** 建模用的标准杆高（米），实例按 height / 该值做 Y 缩放 */
const MODEL_HEIGHT = 8;

/**
 * 给几何体打一个"是否灯头"的顶点标记
 * 合并成一个刚体后无法再按材质拆组，但灯头需要在夜间发光。
 * 在合并前写入 aLamp 属性，材质里按顶点取 0/1，就能在 1 个 drawcall 内
 * 只让灯头部分自发光，不用把灯头拆成第二个 InstancedMesh。
 */
function tagLamp(geometry, value) {
  const count = geometry.attributes.position.count;
  const values = new Float32Array(count).fill(value);
  geometry.setAttribute('aLamp', new BufferAttribute(values, 1));
  return geometry;
}

/** 灯杆+灯臂+灯头+底座的合并几何体 */
function unitStreetLight() {
  const base = tagLamp(new CylinderGeometry(0.2, 0.26, 0.3, 8), 0);
  base.translate(0, 0.15, 0);

  const pole = tagLamp(new CylinderGeometry(0.09, 0.15, MODEL_HEIGHT, 8), 0);
  pole.translate(0, MODEL_HEIGHT / 2, 0);

  // 灯臂从杆顶向 +X 伸出 1.7m
  const arm = tagLamp(new BoxGeometry(1.7, 0.09, 0.11), 0);
  arm.translate(0.85, MODEL_HEIGHT * 0.965, 0);

  // 灯头挂在灯臂末端，略低于灯臂
  const head = tagLamp(new BoxGeometry(0.62, 0.13, 0.26), 1);
  head.translate(1.48, MODEL_HEIGHT * 0.95, 0);

  return mergeGeometries([base, pole, arm, head]);
}

export class StreetLightMesh {
  constructor() {
    this.object3d = new Group();
    this.items = [];
    this.material = null;
    // 夜间系数，由 Scene3D.setTimeOfDay 同步
    this.uNight = uniform(0);
    this.count = 0;
  }

  /** 白天灯头不发光，夜间靠自发光 + Bloom 出光晕，不额外放真实点光源 */
  setNightFactor(value) {
    this.uNight.value = Math.min(1, Math.max(0, value));
  }

  /**
   * @param {object} city dataSource.generateTile() 的产物，需要 city.vegetation.lights
   */
  build(city) {
    const lights = city.vegetation?.lights || [];
    if (!lights.length) return this.object3d;

    const geometry = unitStreetLight();
    if (!geometry) return this.object3d;

    this.material = new MeshStandardNodeMaterial({
      color: new Color('#3d4348'),
      roughness: 0.55,
      metalness: 0.45,
    });
    // 只让 merge 前标记为灯头的顶点自发光，杆与臂保持深灰金属
    const isLamp = attribute('aLamp', 'float');
    this.material.emissiveNode = vec3(1.0, 0.78, 0.45)
      .mul(isLamp)
      .mul(this.uNight)
      .mul(4.0);

    const mesh = new InstancedMesh(geometry, this.material, lights.length);
    mesh.name = 'street-light';

    const dummy = new Object3D();
    for (let i = 0; i < lights.length; i++) {
      const light = lights[i];
      dummy.position.set(light.x, light.y, light.z);
      dummy.rotation.set(0, light.rotation, 0);
      // 只沿 Y 缩放，灯臂长度与截面尺寸保持不变
      dummy.scale.set(1, light.height / MODEL_HEIGHT, 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }

    mesh.instanceMatrix.needsUpdate = true;
    // 细杆在阴影贴图里会闪成虚线，路灯不投影反而更干净
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();

    this.object3d.add(mesh);
    this.items.push({ mesh, geometry });
    this.count = lights.length;

    return this.object3d;
  }

  getCount() {
    return this.count;
  }

  dispose() {
    for (const item of this.items) {
      this.object3d.remove(item.mesh);
      item.geometry.dispose();
    }
    this.items = [];
    this.count = 0;

    if (this.material) {
      this.material.dispose();
      this.material = null;
    }
  }
}
