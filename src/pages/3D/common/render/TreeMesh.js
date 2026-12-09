/**
 * 树木渲染（树干 + 树冠两条 InstancedMesh）
 *
 * 为什么分成两个批次而不是一棵树一个几何体
 *   树的形状差异只有尺寸、朝向与树冠色相，几何本身完全相同。
 *   树干与树冠的材质又不一样（树冠要逐实例颜色，树干是固定褐色），
 *   拆成两条 InstancedMesh 刚好：2 个 drawcall 画完全城几千棵树，
 *   而且不需要把颜色烘进顶点色，树冠换色只改一个属性通道。
 *
 * 几何选择
 *   树干：6 边圆柱，底面略粗（收分），远景看不出棱角
 *   树冠：二十面体（20 面），低多边形的"块面感"与建筑体量同一种语言
 *   不用球体细分：细分球在远景里既费三角形，又因为过于光滑反而像塑料
 *
 * 生长位置
 *   · 行道树的 y = 人行道面（路面 + 路缘石抬高），由生成层算好
 *   · 公园树的 y = 台地面，同样由生成层给出
 *   渲染层只做"单位几何 → 实例矩阵"的映射，不再查任何地形或道路数据
 *
 * 双轨说明
 *   权宜：单位圆柱 + 二十面体 + 逐实例缩放
 *   真实做法：按树种加载 3~5 套 LOD 模型，近景用带树叶面片的模型，
 *     远景换成十字面片或烘焙成的 impostor
 */

import {
  Group,
  InstancedMesh,
  InstancedBufferAttribute,
  MeshStandardNodeMaterial,
  Object3D,
  Color,
  CylinderGeometry,
  IcosahedronGeometry,
} from 'three/webgpu';
import { attribute } from 'three/tsl';

/** 底面坐在 y=0 的单位树干：半径 0.5，高 1，底粗顶细 */
function unitTrunk() {
  const geometry = new CylinderGeometry(0.5, 0.75, 1, 6);
  geometry.translate(0, 0.5, 0);
  return geometry;
}

/** 单位树冠：半径 1 的二十面体，中心在原点 */
function unitCrown() {
  return new IcosahedronGeometry(1, 0);
}

// 树干色。城市行道树的树干被刷白或偏灰，这里取偏冷的深褐
const TRUNK_COLOR = '#4a3f34';

export class TreeMesh {
  constructor() {
    this.object3d = new Group();
    this.items = [];
    this.trunkMaterial = null;
    this.crownMaterial = null;
    this.batches = [];
  }

  /** 树冠材质：只吃逐实例颜色，不接任何贴图 */
  createCrownMaterial() {
    const material = new MeshStandardNodeMaterial({
      roughness: 0.86,
      metalness: 0,
      // 平面着色：把二十面体的每个面独立打光，块面感才出得来
      flatShading: true,
    });
    material.colorNode = attribute('instanceTint', 'vec3');
    return material;
  }

  /**
   * @param {object} city dataSource.generateTile() 的产物，需要 city.vegetation.trees
   */
  build(city) {
    const trees = city.vegetation?.trees || [];
    if (!trees.length) return this.object3d;

    const count = trees.length;
    const trunkGeometry = unitTrunk();
    const crownGeometry = unitCrown();

    this.trunkMaterial = new MeshStandardNodeMaterial({
      color: new Color(TRUNK_COLOR),
      roughness: 0.94,
      metalness: 0,
      // 与树冠同一套低多边形语言
      flatShading: true,
    });
    this.crownMaterial = this.createCrownMaterial();

    const trunkMesh = new InstancedMesh(trunkGeometry, this.trunkMaterial, count);
    const crownMesh = new InstancedMesh(crownGeometry, this.crownMaterial, count);
    trunkMesh.name = 'tree-trunk';
    crownMesh.name = 'tree-crown';

    const tints = new Float32Array(count * 3);
    const dummy = new Object3D();
    const color = new Color();

    for (let i = 0; i < count; i++) {
      const tree = trees[i];

      // 树干占全高 45%，再高就成电线杆；半径随树高线性变化
      const trunkHeight = tree.height * 0.45;
      const trunkRadius = tree.height * 0.03;
      dummy.position.set(tree.x, tree.y, tree.z);
      dummy.rotation.set(0, tree.rotation, 0);
      dummy.scale.set(trunkRadius * 2, trunkHeight, trunkRadius * 2);
      dummy.updateMatrix();
      trunkMesh.setMatrixAt(i, dummy.matrix);

      // 树冠中心略高于树干顶端：让冠底压住树干，不留可见的接缝
      const crownRadius = tree.crownRadius;
      dummy.position.set(
        tree.x,
        tree.y + trunkHeight + crownRadius * 0.45,
        tree.z
      );
      dummy.rotation.set(0, tree.rotation, 0);
      dummy.scale.set(crownRadius, crownRadius * (tree.crownAspect || 1.15), crownRadius);
      dummy.updateMatrix();
      crownMesh.setMatrixAt(i, dummy.matrix);

      color.setRGB(tree.tint[0], tree.tint[1], tree.tint[2]).convertSRGBToLinear();
      tints[i * 3] = color.r;
      tints[i * 3 + 1] = color.g;
      tints[i * 3 + 2] = color.b;
    }

    crownGeometry.setAttribute('instanceTint', new InstancedBufferAttribute(tints, 3));

    for (const mesh of [trunkMesh, crownMesh]) {
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      this.object3d.add(mesh);
    }

    this.items.push({ mesh: trunkMesh, geometry: trunkGeometry });
    this.items.push({ mesh: crownMesh, geometry: crownGeometry });
    this.batches.push({ id: 'trunk', count }, { id: 'crown', count });

    return this.object3d;
  }

  getBatchSummary() {
    return {
      batchCount: this.batches.length,
      total: this.batches.reduce((sum, batch) => sum + batch.count, 0),
    };
  }

  dispose() {
    for (const item of this.items) {
      this.object3d.remove(item.mesh);
      item.geometry.dispose();
    }
    this.items = [];
    this.batches = [];

    if (this.trunkMaterial) {
      this.trunkMaterial.dispose();
      this.trunkMaterial = null;
    }
    if (this.crownMaterial) {
      this.crownMaterial.dispose();
      this.crownMaterial = null;
    }
  }
}
