/**
 * 低空网络静态覆盖物
 *
 * 航路：按审批状态合并成三组 TubeGeometry（通过 / 告警 / 驳回），
 *   三组一共 3 个 drawcall；加色混合让航路像"光带"，夜里尤其清楚。
 * 起降点：坪面 + 信标 + 环形标识，合并成 1 个 mesh。
 * 需求点：InstancedMesh 八面体，1 个 drawcall。
 * 禁飞区：半透明圆柱 + 上下圆环，2 个 drawcall。
 *
 * 只读 network 数据，不反过来改数据。
 */

import {
  Group,
  Mesh,
  InstancedMesh,
  Object3D,
  BufferAttribute,
  Vector3,
  Color,
  CatmullRomCurve3,
  TubeGeometry,
  CylinderGeometry,
  TorusGeometry,
  OctahedronGeometry,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  AdditiveBlending,
  DoubleSide,
} from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const ROUTE_COLORS = {
  approved: '#49d7ff',
  warning: '#ffc857',
  rejected: '#ff5d5d',
};

/** 航路光带半径（米）。太细在 2km 视角下只有一像素 */
const ROUTE_RADIUS = 2.0;

/** 禁飞区高度（米） */
const NO_FLY_HEIGHT = 240;

/**
 * 给几何体打一个整数身份属性
 * 合并后的航路/起降点/禁飞区各自只剩一个 mesh，
 * 射线命中后只能拿到 face 的顶点下标，靠逐顶点 id 才能反查是哪一条。
 */
function tagIdentity(geometry, name, value) {
  const count = geometry.attributes.position.count;
  const values = new Float32Array(count).fill(value);
  geometry.setAttribute(name, new BufferAttribute(values, 1));
  return geometry;
}

export class AirspaceOverlay {
  constructor() {
    this.object3d = new Group();
    this.groups = {
      routes: new Group(),
      stations: new Group(),
      demand: new Group(),
      noFly: new Group(),
      highlight: new Group(),
    };
    for (const group of Object.values(this.groups)) {
      this.object3d.add(group);
    }
    this.network = null;
  }

  /**
   * @param {object} network createLowAltitudeNetwork() 的产物
   */
  build(network) {
    this.clear();
    this.network = network;
    this.buildRoutes(network.routes || []);
    this.buildStations(network.stations || []);
    this.buildDemand(network.demand || []);
    this.buildNoFlyZones(network.noFlyZones || []);
    return this.object3d;
  }

  buildRoutes(routes) {
    const buckets = { approved: [], warning: [], rejected: [] };

    routes.forEach((route, routeIndex) => {
      if (!route.path || route.path.length < 2) return;
      const key =
        route.status === 'rejected'
          ? 'rejected'
          : route.status === 'warning'
            ? 'warning'
            : 'approved';

      const points = route.path.map((point) => new Vector3(point.x, point.y, point.z));
      // centripetal 对折线更稳，不会在起降的直角转弯处甩出大回环
      const curve = new CatmullRomCurve3(points, false, 'centripetal');
      const segments = Math.min(240, Math.max(12, points.length * 10));
      const geometry = new TubeGeometry(curve, segments, ROUTE_RADIUS, 4, false);
      buckets[key].push(tagIdentity(geometry, 'aRouteId', routeIndex));
    });

    for (const [key, geometries] of Object.entries(buckets)) {
      if (geometries.length === 0) continue;
      const merged = mergeGeometries(geometries);
      geometries.forEach((geometry) => geometry.dispose());
      if (!merged) continue;

      const material = new MeshBasicNodeMaterial({
        color: new Color(ROUTE_COLORS[key]),
        transparent: true,
        opacity: key === 'rejected' ? 0.5 : 0.85,
        depthWrite: false,
        side: DoubleSide,
        blending: AdditiveBlending,
      });

      const mesh = new Mesh(merged, material);
      mesh.name = `air-route-${key}`;
      mesh.userData.pickType = 'route';
      this.groups.routes.add(mesh);
    }
  }

  buildStations(stations) {
    if (stations.length === 0) return;
    const geometries = [];

    stations.forEach((station, stationIndex) => {
      const pad = new CylinderGeometry(9, 9, 1.2, 20);
      pad.translate(station.x, station.padY, station.z);

      const beacon = new CylinderGeometry(0.55, 0.55, 18, 8);
      beacon.translate(station.x, station.padY + 9, station.z);

      const ring = new TorusGeometry(9, 0.5, 6, 28);
      ring.rotateX(Math.PI / 2);
      ring.translate(station.x, station.padY + 0.7, station.z);

      for (const geometry of [pad, beacon, ring]) {
        geometries.push(tagIdentity(geometry, 'aStationId', stationIndex));
      }
    });

    const merged = mergeGeometries(geometries);
    geometries.forEach((geometry) => geometry.dispose());
    if (!merged) return;

    const material = new MeshStandardNodeMaterial({
      color: new Color('#10262e'),
      emissive: new Color('#49d7ff'),
      emissiveIntensity: 1.3,
      roughness: 0.4,
      metalness: 0.4,
    });
    const mesh = new Mesh(merged, material);
    mesh.name = 'air-stations';
    mesh.userData.pickType = 'station';
    this.groups.stations.add(mesh);
  }

  buildDemand(demand) {
    if (demand.length === 0) return;

    const geometry = new OctahedronGeometry(4.5, 0);
    const material = new MeshStandardNodeMaterial({
      color: new Color('#2a1c0c'),
      emissive: new Color('#ffb347'),
      emissiveIntensity: 1.6,
      roughness: 0.6,
    });
    const mesh = new InstancedMesh(geometry, material, demand.length);
    mesh.name = 'air-demand';
    mesh.userData.pickType = 'demand';

    const dummy = new Object3D();
    demand.forEach((point, index) => {
      dummy.position.set(point.x, point.groundY + 5, point.z);
      dummy.rotation.set(0, index * 0.7, 0);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    // 实例位置写完后必须重算包围球，否则相机动一下整批标记会被裁掉
    mesh.computeBoundingSphere();

    this.groups.demand.add(mesh);
  }

  buildNoFlyZones(zones) {
    if (zones.length === 0) return;

    const shells = [];
    const rings = [];

    zones.forEach((zone, zoneIndex) => {
      const groundY = zone.groundY ?? 0;

      const shell = new CylinderGeometry(
        zone.radius,
        zone.radius,
        NO_FLY_HEIGHT,
        40,
        1,
        true
      );
      shell.translate(zone.x, groundY + NO_FLY_HEIGHT / 2, zone.z);
      shells.push(tagIdentity(shell, 'aZoneId', zoneIndex));

      for (const y of [groundY + 2, groundY + NO_FLY_HEIGHT]) {
        const ring = new TorusGeometry(zone.radius, 0.8, 6, 64);
        ring.rotateX(Math.PI / 2);
        ring.translate(zone.x, y, zone.z);
        rings.push(tagIdentity(ring, 'aZoneId', zoneIndex));
      }
    });

    const shellGeometry = mergeGeometries(shells);
    shells.forEach((geometry) => geometry.dispose());
    if (shellGeometry) {
      const material = new MeshBasicNodeMaterial({
        color: new Color('#ff4d4f'),
        transparent: true,
        opacity: 0.055,
        depthWrite: false,
        side: DoubleSide,
      });
      const mesh = new Mesh(shellGeometry, material);
      mesh.name = 'air-no-fly-shell';
      // 圆柱壳体不参与拾取：半径大，会把内部的航路全部挡住；只让圆环可点
      this.groups.noFly.add(mesh);
    }

    const ringGeometry = mergeGeometries(rings);
    rings.forEach((geometry) => geometry.dispose());
    if (ringGeometry) {
      const material = new MeshBasicNodeMaterial({
        color: new Color('#ff6b6b'),
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        blending: AdditiveBlending,
        side: DoubleSide,
      });
      const mesh = new Mesh(ringGeometry, material);
      mesh.name = 'air-no-fly-ring';
      mesh.userData.pickType = 'noFly';
      this.groups.noFly.add(mesh);
    }
  }

  /** 图层开关 */
  setLayer(name, visible) {
    const group = this.groups[name];
    if (group) group.visible = visible;
  }

  /** 可拾取对象：航路 / 起降点 / 需求点 / 禁飞区圆环 */
  getPickables() {
    return [
      ...this.groups.routes.children,
      ...this.groups.stations.children,
      ...this.groups.demand.children,
      ...this.groups.noFly.children.filter((child) => child.userData.pickType),
    ];
  }

  /**
   * 从射线命中结果反查数据对象
   * 合并后的 mesh 只能拿到 face 顶点下标，靠逐顶点 id 属性还原身份。
   */
  resolvePick(intersection) {
    if (!this.network) return null;
    const type = intersection.object.userData.pickType;
    if (!type) return null;

    if (type === 'demand') {
      const item = this.network.demand[intersection.instanceId];
      return item ? { type, item } : null;
    }

    const attributeName =
      type === 'route' ? 'aRouteId' : type === 'station' ? 'aStationId' : 'aZoneId';
    const attribute = intersection.object.geometry?.attributes?.[attributeName];
    const face = intersection.face;
    if (!attribute || !face) return null;

    const id = Math.round(attribute.getX(face.a));
    const list =
      type === 'route'
        ? this.network.routes
        : type === 'station'
          ? this.network.stations
          : this.network.noFlyZones;
    const item = list?.[id];
    return item ? { type, item } : null;
  }

  /** 射线拾取，返回 { type, item } 或 null */
  raycast(raycaster) {
    const hits = raycaster.intersectObjects(this.getPickables(), false);
    for (const hit of hits) {
      const resolved = this.resolvePick(hit);
      if (resolved) return resolved;
    }
    return null;
  }

  /** 悬停 / 选中高亮：单独一层，不改原航路材质 */
  highlight(pick) {
    this.clearHighlight();
    if (!pick || !pick.item) return;

    const { type, item } = pick;
    let geometry = null;
    let material = null;

    if (type === 'route' && item.path?.length > 1) {
      const points = item.path.map((point) => new Vector3(point.x, point.y, point.z));
      const curve = new CatmullRomCurve3(points, false, 'centripetal');
      geometry = new TubeGeometry(curve, 180, 4.5, 5, false);
      material = new MeshBasicNodeMaterial({
        color: new Color('#ffffff'),
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        side: DoubleSide,
        blending: AdditiveBlending,
      });
    } else if (type === 'station') {
      geometry = new TorusGeometry(13, 1.3, 8, 40);
      geometry.rotateX(Math.PI / 2);
      geometry.translate(item.x, item.padY + 1.5, item.z);
      material = new MeshBasicNodeMaterial({
        color: new Color('#ffffff'),
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        blending: AdditiveBlending,
      });
    } else if (type === 'demand') {
      geometry = new OctahedronGeometry(7, 0);
      geometry.translate(item.x, item.groundY + 5, item.z);
      material = new MeshBasicNodeMaterial({
        color: new Color('#ffffff'),
        wireframe: true,
        transparent: true,
        opacity: 0.9,
      });
    } else if (type === 'noFly') {
      geometry = new TorusGeometry(item.radius, 1.6, 8, 64);
      geometry.rotateX(Math.PI / 2);
      geometry.translate(item.x, (item.groundY ?? 0) + 2, item.z);
      material = new MeshBasicNodeMaterial({
        color: new Color('#ffffff'),
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        blending: AdditiveBlending,
      });
    }

    if (!geometry || !material) return;
    const mesh = new Mesh(geometry, material);
    mesh.name = 'air-highlight';
    this.groups.highlight.add(mesh);
  }

  clearHighlight() {
    const group = this.groups.highlight;
    for (const child of [...group.children]) {
      group.remove(child);
      child.geometry?.dispose();
      child.material?.dispose();
    }
  }

  clear() {
    this.clearHighlight();
    for (const group of Object.values(this.groups)) {
      for (const child of [...group.children]) {
        group.remove(child);
        child.geometry?.dispose();
        const materials = Array.isArray(child.material) ? child.material : [child.material];
        materials.forEach((material) => material?.dispose());
      }
    }
    this.network = null;
  }

  dispose() {
    this.clear();
    this.object3d.clear();
  }
}
