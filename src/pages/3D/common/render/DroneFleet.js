/**
 * 无人机机队
 *
 * 一条通过的航路对应一架无人机，沿航路循环飞行。
 * 无人机是实例化的，整队 1 个 drawcall；机身自发光通过
 * 逐实例相位做闪烁，夜里配合 Bloom 就是航空灯。
 *
 * 第一版不做调度与排队：每架飞机独立循环，
 * 指标里的时效已经由航路长度与固定装卸时间估算。
 */

import {
  Group,
  InstancedMesh,
  InstancedBufferAttribute,
  Object3D,
  Color,
  BoxGeometry,
  CylinderGeometry,
  MeshStandardNodeMaterial,
} from 'three/webgpu';
import { attribute, uniform, vec3, sin } from 'three/tsl';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** 机身尺寸（米）。真实多旋翼约 1~2m，这里放大到 5m 左右才看得见 */
function createDroneGeometry() {
  const parts = [new BoxGeometry(2.4, 0.6, 2.4)];

  for (const [sx, sz] of [
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ]) {
    // 机臂沿局部 +X 建模，再绕 Y 转到对角线方向
    const arm = new BoxGeometry(3.2, 0.14, 0.2);
    arm.rotateY(Math.atan2(-sz, sx));
    arm.translate(sx * 1.6, 0, sz * 1.6);
    parts.push(arm);

    const rotor = new CylinderGeometry(0.95, 0.95, 0.08, 10);
    rotor.translate(sx * 2.05, 0.15, sz * 2.05);
    parts.push(rotor);
  }

  return mergeGeometries(parts);
}

/** 预计算折线的累计长度，便于按里程采样 */
function buildSegments(path) {
  const segments = [];
  let total = 0;

  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const length = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
    if (length < 0.01) continue;
    segments.push({ a, b, length, start: total });
    total += length;
  }

  return { segments, total };
}

export class DroneFleet {
  constructor() {
    this.object3d = new Group();
    this.mesh = null;
    this.drones = [];
    this.elapsed = 0;
    this.speed = 15;
    // 航空灯闪烁的共享时间
    this.uTime = uniform(0);
  }

  /**
   * @param {object} network createLowAltitudeNetwork() 的产物
   */
  build(network) {
    this.clear();

    const routes = (network.routes || [])
      .filter((route) => route.path && route.status !== 'rejected')
      .slice(0, 30);

    this.speed = network.options?.cruiseSpeed || 15;
    this.drones = routes.map((route, index) => {
      const { segments, total } = buildSegments(route.path);
      return {
        segments,
        total,
        // 沿航路均匀错开，避免所有飞机同时从起点出发
        distance: (index / Math.max(1, routes.length)) * total,
      };
    });

    if (this.drones.length === 0) return this.object3d;

    const geometry = createDroneGeometry();
    const material = new MeshStandardNodeMaterial({
      color: new Color('#1c2a36'),
      roughness: 0.45,
      metalness: 0.5,
    });

    // 逐实例相位：sin(time * 4.5 + phase) 做闪烁，不影响其他实例
    const phase = attribute('aPhase', 'float');
    const blink = sin(this.uTime.mul(4.5).add(phase)).mul(0.5).add(0.5);
    material.emissiveNode = vec3(0.25, 0.8, 1).mul(blink.mul(1.8).add(0.4));

    const mesh = new InstancedMesh(geometry, material, this.drones.length);
    mesh.name = 'air-drones';
    mesh.frustumCulled = false;

    const phases = new Float32Array(this.drones.length);
    for (let i = 0; i < this.drones.length; i++) {
      phases[i] = i * 1.7;
    }
    geometry.setAttribute('aPhase', new InstancedBufferAttribute(phases, 1));

    this.mesh = mesh;
    this.object3d.add(mesh);
    this.resetPositions();
    return this.object3d;
  }

  /** 把每架飞机放到初始里程处 */
  resetPositions() {
    if (!this.mesh) return;
    const dummy = new Object3D();

    this.drones.forEach((drone, index) => {
      this.sample(drone, drone.distance, dummy);
      dummy.updateMatrix();
      this.mesh.setMatrixAt(index, dummy.matrix);
    });

    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.computeBoundingSphere();
  }

  /** 按里程采样位置与朝向 */
  sample(drone, distance, dummy) {
    const { segments, total } = drone;
    if (segments.length === 0 || total <= 0) {
      dummy.position.set(0, 0, 0);
      return;
    }

    const clamped = Math.min(Math.max(distance, 0), total - 1e-6);
    let segment = segments[segments.length - 1];

    for (const item of segments) {
      if (clamped <= item.start + item.length) {
        segment = item;
        break;
      }
    }

    const t = Math.min(1, Math.max(0, (clamped - segment.start) / segment.length));
    const { a, b } = segment;

    dummy.position.set(
      a.x + (b.x - a.x) * t,
      a.y + (b.y - a.y) * t,
      a.z + (b.z - a.z) * t
    );
    // 模型不是严格朝前的，但让机头大致对着飞行方向，运动更自然
    dummy.rotation.set(0, Math.atan2(b.x - a.x, b.z - a.z), 0);
  }

  /**
   * 推进一步
   * @param {number} delta 秒
   */
  advance(delta) {
    if (!this.mesh || this.drones.length === 0) return false;

    this.elapsed += delta;
    this.uTime.value = this.elapsed;

    const dummy = new Object3D();
    for (let i = 0; i < this.drones.length; i++) {
      const drone = this.drones[i];
      drone.distance = (drone.distance + this.speed * delta) % drone.total;
      this.sample(drone, drone.distance, dummy);
      dummy.updateMatrix();
      this.mesh.setMatrixAt(i, dummy.matrix);
    }

    this.mesh.instanceMatrix.needsUpdate = true;
    return true;
  }

  setVisible(visible) {
    this.object3d.visible = visible;
  }

  getCount() {
    return this.drones.length;
  }

  clear() {
    if (this.mesh) {
      this.object3d.remove(this.mesh);
      this.mesh.geometry.dispose();
      this.mesh.material.dispose();
      this.mesh = null;
    }
    this.drones = [];
    this.elapsed = 0;
    this.uTime.value = 0;
  }

  dispose() {
    this.clear();
    this.object3d.clear();
  }
}
