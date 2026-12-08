import * as THREE from 'three';
import { buildTimelineLayout, SPAN_PAD, SPAN_Z } from './buildNodes';
import { prefersReducedMotion } from '../composables/useReducedMotion';

/**
 * 纵深时间轴场景
 *
 * 职责只有一个：把「时间」画成一条可以向里走的空间轴。
 * 1. 不渲染任何 3D 文字，年份标签由 HTML 层负责（清晰、可选中、可读屏）；
 * 2. 按需渲染：只在滚动进度变化、选中变化、窗口尺寸变化时跑帧，静止即停；
 * 3. 相机固定角度沿 Z 轴推进，不提供旋转 / 缩放 / 拖拽，避免把浏览变成操作。
 */

const FOG_NEAR = 7; // 雾起点：近处保持清晰
const FOG_FAR = 30; // 雾终点：远端自然淡进背景，替代直接消失
const CAM_BACK = 9; // 相机落后焦点多少
const CAM_HEIGHT = 2.7;
const CAM_SIDE = 3.6;
const LOOK_AHEAD = 4.2;

export class Timeline3D {
  constructor(container, options = {}) {
    const { timeline = [], span, palette = {}, onLabels } = options;

    this.container = container;
    this.onLabels = onLabels || (() => {});
    this.reduced = prefersReducedMotion();
    this.layout = buildTimelineLayout(timeline, span);
    this.activeId = null;
    this.progress = 0;
    this.focus = 0;
    this.targetFocus = 0;
    this.rafId = null;
    this.paused = false;
    this.lastLabelKey = '';

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    this.width = width;
    this.height = height;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(new THREE.Color(palette.bg || '#0b0b0d'), FOG_NEAR, FOG_FAR);

    this.camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 140);

    this.buildAxis();
    this.buildNodes();
    this.setPalette(palette);
    this.applyCamera();
    this.render();

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
  }

  // ---------- 场景搭建 ----------

  buildAxis() {
    const length = this.layout.length;

    // 主轴：用细方柱而不是 Line，Line 的线宽在多数平台被忽略，会细到看不见
    this.spineMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const spine = new THREE.Mesh(
      new THREE.BoxGeometry(0.028, 0.028, length + 2),
      this.spineMaterial,
    );
    spine.position.z = length / 2;
    this.scene.add(spine);

    // 年份刻度：横向短线，作为时间间距的可读参照
    this.tickMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });
    this.tickGeometry = new THREE.BoxGeometry(0.9, 0.012, 0.012);
    this.yearTicks = this.layout.years.map((item) => {
      const mesh = new THREE.Mesh(this.tickGeometry, this.tickMaterial);
      mesh.position.set(0, 0, item.z);
      this.scene.add(mesh);
      return { ...item, mesh };
    });
  }

  buildNodes() {
    // 柱体共用单位几何体，靠 scale 表达不同高度，避免为每个节点新建 geometry
    this.barGeometry = new THREE.BoxGeometry(1, 1, 1);
    this.records = new Map();

    const tailPoints = [];

    this.layout.nodes.forEach((node) => {
      const material = new THREE.MeshBasicMaterial({ color: 0xffffff });
      const mesh = new THREE.Mesh(this.barGeometry, material);
      mesh.position.set(0, (node.dir * node.height) / 2, node.startZ);
      mesh.scale.set(0.055, node.height, 0.055);
      this.scene.add(mesh);
      this.records.set(node.id, { node, mesh, material });

      // 时长尾线：标出条目从开始到结束覆盖的时间段，重叠关系一眼可见
      tailPoints.push(
        0,
        node.dir * (node.height + 0.07),
        node.startZ,
        0,
        node.dir * (node.height + 0.07),
        node.endZ,
      );
    });

    const tailGeometry = new THREE.BufferGeometry();
    tailGeometry.setAttribute('position', new THREE.Float32BufferAttribute(tailPoints, 3));
    this.tailMaterial = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true });
    this.scene.add(new THREE.LineSegments(tailGeometry, this.tailMaterial));
  }

  setPalette(source) {
    this.palette = {
      bg: new THREE.Color(source.bg || '#0b0b0d'),
      line: new THREE.Color(source.line || '#3a3a40'),
      dim: new THREE.Color(source.text3 || '#6d6b66'),
      accent: new THREE.Color(source.accent || '#e4573d'),
    };

    if (this.scene.fog) this.scene.fog.color.copy(this.palette.bg);
    this.spineMaterial.color.copy(this.palette.line);
    this.tickMaterial.color.copy(this.palette.dim);
    this.tailMaterial.color.copy(this.palette.dim);
    this.applyNodeColors();
    this.schedule();
  }

  applyNodeColors() {
    this.records.forEach((record, id) => {
      const isActive = id === this.activeId;
      record.material.color.copy(isActive ? this.palette.accent : this.palette.dim);
      // 选中态同时加粗一点，避免只靠颜色区分
      const widthScale = isActive ? 0.11 : 0.055;
      record.mesh.scale.x = widthScale;
      record.mesh.scale.z = widthScale;
    });
  }

  setActive(id) {
    if (this.activeId === id) return;
    this.activeId = id;
    this.applyNodeColors();
    this.schedule();
  }

  // ---------- 相机 ----------

  setProgress(progress) {
    const clamped = Math.min(1, Math.max(0, progress));
    this.progress = clamped;
    const min = SPAN_PAD - 1.4;
    // 焦点从首个节点前推进到末个节点后，覆盖整条轴
    const max = SPAN_PAD + SPAN_Z + 1.4;
    this.targetFocus = min + clamped * (max - min);
    if (this.reduced) this.focus = this.targetFocus;
    this.schedule();
  }

  applyCamera() {
    this.camera.position.set(CAM_SIDE, CAM_HEIGHT, this.focus - CAM_BACK);
    this.camera.lookAt(0, 0.15, this.focus + LOOK_AHEAD);
    this.camera.updateMatrixWorld(true);
  }

  // 把年份刻度的世界坐标投影成画布坐标，交给 HTML 层渲染
  emitLabels() {
    const labels = [];
    const point = new THREE.Vector3();

    this.yearTicks.forEach((tick) => {
      point.set(0, 0.3, tick.z);
      const view = point.clone().applyMatrix4(this.camera.matrixWorldInverse);
      const depth = -view.z;
      if (depth < 3 || depth > FOG_FAR - 3) return;

      const ndc = point.clone().project(this.camera);
      if (Math.abs(ndc.x) > 1.02 || Math.abs(ndc.y) > 1.02) return;

      labels.push({
        key: `${tick.year}`,
        text: `${tick.year}`,
        depth,
        x: (ndc.x * 0.5 + 0.5) * this.width,
        y: (-ndc.y * 0.5 + 0.5) * this.height,
      });
    });

    labels.sort((a, b) => b.depth - a.depth);
    const visible = labels.slice(0, 7);

    // 位置取整后再比对，避免每帧把亚像素级变化推给 Vue
    const key = visible.map((item) => `${item.text}:${Math.round(item.x)}:${Math.round(item.y)}`).join('|');
    if (key === this.lastLabelKey) return;
    this.lastLabelKey = key;
    this.onLabels(visible);
  }

  // ---------- 渲染 ----------

  schedule() {
    if (this.rafId != null || this.paused) return;
    this.rafId = requestAnimationFrame(this.loop);
  }

  loop = () => {
    this.rafId = null;
    let animating = false;

    const diff = this.targetFocus - this.focus;
    if (Math.abs(diff) > 0.004) {
      this.focus += diff * 0.18;
      animating = true;
    } else {
      this.focus = this.targetFocus;
    }

    this.applyCamera();
    this.render();
    if (animating) this.schedule();
  };

  render() {
    this.renderer.render(this.scene, this.camera);
    this.emitLabels();
  }

  invalidate() {
    this.schedule();
  }

  resize() {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (!width || !height) return;
    this.width = width;
    this.height = height;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.applyCamera();
    this.lastLabelKey = '';
    this.render();
  }

  // 打印前后暂停/恢复：避免打印瞬间后台仍在跑帧
  pause() {
    this.paused = true;
    if (this.rafId != null) cancelAnimationFrame(this.rafId);
    this.rafId = null;
  }

  resume() {
    if (!this.paused) return;
    this.paused = false;
    this.schedule();
  }

  dispose() {
    if (this.rafId != null) cancelAnimationFrame(this.rafId);
    this.rafId = null;
    if (this.resizeObserver) this.resizeObserver.disconnect();

    this.scene.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        if (Array.isArray(child.material)) child.material.forEach((item) => item.dispose());
        else child.material.dispose();
      }
    });

    this.renderer.dispose();
    const canvas = this.renderer.domElement;
    if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
    this.records.clear();
  }
}
