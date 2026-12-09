/**
 * 屋顶设备渲染
 *
 * 为什么单独一层、而不是并进 BuildingMesh
 *   屋顶设备是"实心杂物"：空调外机、水箱、电梯机房。
 *   它们身上不该出现窗格。而 BuildingMesh 的材质是一张会
 *   给所有竖直面画窗的着色器 —— 混进去就会变成一堆带窗户的小盒子。
 *   所以这里用独立材质，只吃逐实例颜色，不接立面节点图。
 *
 * 为什么只有两种几何体
 *   hvac / penthouse 都是长方体，差别只在长宽高比例，
 *   而比例本来就由实例矩阵的缩放表达，没必要做成两套几何体。
 *   只有水箱要圆柱，所以一共 2 个 InstancedMesh。
 *   设备件数远多于楼栋数（每栋 1~4 件），但批次只加 2 个。
 *
 * 双轨说明
 *   权宜：单位盒 / 单位柱 + 实例缩放的参数化设备
 *   真实做法：加载设备模型（按类型归并 + 实例化），
 *     或把屋顶设备烘进建筑的远景模型里，只在近景 LOD 单独渲染
 */

import {
  Group,
  BoxGeometry,
  CylinderGeometry,
  InstancedMesh,
  InstancedBufferAttribute,
  MeshStandardNodeMaterial,
  Object3D,
  Color,
} from 'three/webgpu';
import { attribute } from 'three/tsl';

/** 底面坐在 y=0 的单位盒 */
function unitBox() {
  const geometry = new BoxGeometry(1, 1, 1);
  geometry.translate(0, 0.5, 0);
  return geometry;
}

/** 底面坐在 y=0 的单位圆柱（10 边足够，设备在远景里很小） */
function unitCylinder() {
  const geometry = new CylinderGeometry(0.5, 0.5, 1, 10);
  geometry.translate(0, 0.5, 0);
  return geometry;
}

const PROP_GEOMETRY = {
  hvac: unitBox,
  penthouse: unitBox,
  tank: unitCylinder,
};

export class RooftopMesh {
  constructor() {
    this.object3d = new Group();
    this.items = [];
    this.material = null;
    this.batches = [];
  }

  /** 设备材质：粗糙金属/混凝土，只要逐实例颜色 */
  createMaterial() {
    const material = new MeshStandardNodeMaterial({
      roughness: 0.9,
      metalness: 0.08,
    });
    material.colorNode = attribute('instanceTint', 'vec3');
    return material;
  }

  /**
   * @param {object} city dataSource.generateTile() 的产物，需要 city.rooftopProps
   */
  build(city) {
    const props = city.rooftopProps || [];
    if (!props.length) return this.object3d;

    // 按几何体种类聚合：只有 box / cylinder 两类
    const groups = new Map();
    for (const prop of props) {
      const key = prop.kind === 'tank' ? 'tank' : 'box';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(prop);
    }

    this.material = this.createMaterial();

    const dummy = new Object3D();
    const color = new Color();

    for (const [key, list] of groups) {
      const createGeometry = key === 'tank' ? unitCylinder : unitBox;
      const geometry = createGeometry();
      const tints = new Float32Array(list.length * 3);

      const mesh = new InstancedMesh(geometry, this.material, list.length);
      mesh.name = `rooftop-${key}`;

      for (let i = 0; i < list.length; i++) {
        const prop = list[i];

        dummy.position.set(prop.center[0], prop.baseY, prop.center[1]);
        dummy.rotation.set(0, prop.rotation, 0);
        dummy.scale.set(prop.width, prop.height, prop.depth);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);

        color.setRGB(prop.tint[0], prop.tint[1], prop.tint[2]).convertSRGBToLinear();
        tints[i * 3] = color.r;
        tints[i * 3 + 1] = color.g;
        tints[i * 3 + 2] = color.b;
      }

      geometry.setAttribute('instanceTint', new InstancedBufferAttribute(tints, 3));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();

      this.object3d.add(mesh);
      this.items.push({ mesh, geometry });
      this.batches.push({ id: key, count: list.length });
    }

    return this.object3d;
  }

  getBatchSummary() {
    return {
      batchCount: this.batches.length,
      instanceCount: this.batches.reduce((sum, batch) => sum + batch.count, 0),
    };
  }

  dispose() {
    for (const item of this.items) {
      this.object3d.remove(item.mesh);
      item.mesh.dispose?.();
      item.geometry.dispose();
    }
    if (this.material) {
      this.material.dispose();
      this.material = null;
    }
    this.items = [];
    this.batches = [];
  }
}
