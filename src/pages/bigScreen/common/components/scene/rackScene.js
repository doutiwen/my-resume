import * as THREE from 'three';

/**
 * 机房空间索引 · 轴测场景
 *
 * 约定（与大屏其余部分保持一致）：
 * 1. 3D 只承担“空间索引”：45° 正轴测、固定视角，不提供旋转 / 缩放 / 漫游；
 * 2. 具体读数留在 2D 面板，3D 里只有颜色语义与悬停标签；
 * 3. 按需渲染：仅悬停、选中、主题过渡、严重机柜呼吸环运行时才跑 rAF，空闲不耗帧。
 */

// ---------- 场地尺寸（单位：米）----------
const RACK_W = 0.6; // 机柜面宽 600mm
const RACK_D = 1.2; // 机柜进深 1200mm
const RACK_H = 2.0; // 机柜高度 2000mm
const COL_STEP = 0.68; // 8 列，列间距 80mm
const AISLE = 1.2; // 冷通道 1200mm
const GROUND_W = 7.2;
const GROUND_D = 5.4;
const GRID_STEP = 1.2;
const PALETTE_MS = 180; // 主题过渡时长，与 CSS 的 0.18s 对齐
const PULSE_MS = 1200; // 严重机柜柱脚呼吸周期

// 方位角 45° + 俯角 35.264°，即标准正轴测方向
const CAMERA_DIR = new THREE.Vector3(1, 1, 1).normalize();

export class RackScene {
  constructor(container, handlers = {}) {
    this.container = container;
    this.onHover = handlers.onHover || (() => {});
    this.onSelect = handlers.onSelect || (() => {});
    this.onAnchors = handlers.onAnchors || (() => {});

    this.records = new Map(); // id -> { mesh, material, ring, view }
    this.hoveredId = null;
    this.selectedId = null;
    this.palette = null;
    this.paletteFrom = null;
    this.paletteTo = null;
    this.paletteStart = 0;
    this.pulseActive = false;
    this.rafId = null;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 80);
    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();

    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.buildLights();
    this.buildGround();
    this.buildRacks();
    this.buildOutlines();

    // 事件绑定：指针只在画布上交互，页面其他区域不受影响
    this.handleMove = (e) => this.onPointerMove(e);
    this.handleLeave = () => this.onPointerLeave();
    this.handleClick = () => {
      if (this.hoveredId) this.onSelect(this.hoveredId);
    };
    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.addEventListener('pointermove', this.handleMove);
    canvas.addEventListener('pointerleave', this.handleLeave);
    canvas.addEventListener('click', this.handleClick);

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);

    this.resize();
  }

  // ---------- 场景搭建 ----------

  buildLights() {
    // 环境光打底，主光来自右上前方，让顶面 / 两个侧面形成清晰的三级明度
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.6));
    const key = new THREE.DirectionalLight(0xffffff, 0.5);
    key.position.set(4, 6, 5);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xffffff, 0.18);
    fill.position.set(-5, 3, -4);
    this.scene.add(fill);
  }

  buildGround() {
    const halfW = GROUND_W / 2;
    const halfD = GROUND_D / 2;

    // 地台：比面板底色略深，形成“下沉的机房地面”
    this.slabMaterial = new THREE.MeshBasicMaterial({ color: 0x0b0f14 });
    const slab = new THREE.Mesh(new THREE.PlaneGeometry(GROUND_W, GROUND_D), this.slabMaterial);
    slab.rotation.x = -Math.PI / 2;
    slab.position.y = -0.004;
    this.root.add(slab);

    // 冷通道地面用品牌色的低透明度色带，明确两排机柜面对面的关系
    this.aisleMaterial = new THREE.MeshBasicMaterial({
      color: 0x2fd8e8,
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
    });
    const aisle = new THREE.Mesh(new THREE.PlaneGeometry(GROUND_W - 1.2, AISLE), this.aisleMaterial);
    aisle.rotation.x = -Math.PI / 2;
    aisle.position.y = 0;
    this.root.add(aisle);

    // 1.2m 地面网格：给机柜尺寸一个可读的参照
    this.gridMaterial = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.6 });
    const points = [];
    for (let x = -halfW; x <= halfW + 1e-6; x += GRID_STEP) points.push(x, 0, -halfD, x, 0, halfD);
    for (let z = -halfD; z <= halfD + 1e-6; z += GRID_STEP) points.push(-halfW, 0, z, halfW, 0, z);
    const gridGeo = new THREE.BufferGeometry();
    gridGeo.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    const grid = new THREE.LineSegments(gridGeo, this.gridMaterial);
    grid.position.y = 0.002;
    this.root.add(grid);

    // 地台外框，收住画面边界
    this.borderMaterial = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.45 });
    const borderGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-halfW, 0, -halfD),
      new THREE.Vector3(halfW, 0, -halfD),
      new THREE.Vector3(halfW, 0, halfD),
      new THREE.Vector3(-halfW, 0, halfD),
    ]);
    const border = new THREE.LineLoop(borderGeo, this.borderMaterial);
    border.position.y = 0.003;
    this.root.add(border);
  }

  buildRacks() {
    // 16 台机柜共用同一份几何体，材质各自持有以支持单独调色
    this.rackGeometry = new THREE.BoxGeometry(RACK_W, RACK_H, RACK_D);
    // 每台机柜都描一层淡边，否则相邻机柜颜色接近时会糊成一整块
    this.edgeGeometry = new THREE.EdgesGeometry(this.rackGeometry);
    this.edgeMaterial = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.5 });
    this.ringGeometry = new THREE.RingGeometry(0.5, 0.62, 44);
    this.ringGeometry.rotateX(-Math.PI / 2);
    this.ringMaterial = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
    });

    this.rackGroup = new THREE.Group();
    this.root.add(this.rackGroup);
    this.rackMeshes = [];

    ['A', 'B'].forEach((row) => {
      for (let col = 1; col <= 8; col += 1) {
        const id = `${row}${col}`;
        const x = (col - 4.5) * COL_STEP;
        // A 排在远侧、B 排在近侧，两排柜门相对，中间即冷通道
        const z = (row === 'A' ? -1 : 1) * (RACK_D / 2 + AISLE / 2);

        const material = new THREE.MeshLambertMaterial({ color: 0xffffff });
        const mesh = new THREE.Mesh(this.rackGeometry, material);
        mesh.position.set(x, RACK_H / 2, z);
        mesh.userData.rackId = id;
        this.rackGroup.add(mesh);
        this.rackMeshes.push(mesh);

        const edges = new THREE.LineSegments(this.edgeGeometry, this.edgeMaterial);
        edges.position.copy(mesh.position);
        this.rackGroup.add(edges);

        // 严重机柜柱脚的呼吸环，默认隐藏，由状态驱动显隐
        const ring = new THREE.Mesh(this.ringGeometry, this.ringMaterial);
        ring.position.set(x, 0.012, z);
        ring.scale.set(1.4, 1, 1.5);
        ring.visible = false;
        this.rackGroup.add(ring);

        this.records.set(id, { mesh, material, ring, view: null });
      }
    });
  }

  buildOutlines() {
    // 选中与悬停各一条描边，靠缩放区分层次
    this.selectedOutline = this.createOutline(1.006);
    this.hoverOutline = this.createOutline(1.018);
  }

  createOutline(scale) {
    const material = new THREE.LineBasicMaterial({
      transparent: true,
      opacity: 0.95,
      depthTest: false, // 描边需要穿透机柜可见，否则后排选中看不出效果
    });
    const line = new THREE.LineSegments(this.edgeGeometry, material);
    line.scale.setScalar(scale);
    line.visible = false;
    this.root.add(line);
    return line;
  }

  // ---------- 数据与配色 ----------

  setPalette(source) {
    const to = {};
    Object.entries(source).forEach(([key, value]) => {
      to[key] = new THREE.Color(value);
    });

    if (!this.palette) {
      this.palette = to;
      this.applyStaticColors();
      this.applyRackColors();
      this.invalidate();
      return;
    }

    // 两份调色板做 180ms 插值，避免切换主题时 3D 与 2D 的过渡节奏不一致
    const from = {};
    Object.entries(this.palette).forEach(([key, color]) => {
      from[key] = color.clone();
    });
    this.paletteFrom = from;
    this.paletteTo = to;
    this.paletteStart = performance.now();
    this.invalidate();
  }

  setRacks(views) {
    views.forEach((view) => {
      const record = this.records.get(view.id);
      if (record) record.view = view;
    });
    this.applyRackColors();
    this.updateRings();
    this.invalidate();
  }

  setSelected(id) {
    this.selectedId = id;
    this.applyRackColors();
    this.applyOutline(this.selectedOutline, this.selectedId, 'brand');
    this.invalidate();
  }

  applyStaticColors() {
    if (!this.palette) return;
    const p = this.palette;
    this.slabMaterial.color.copy(p.bg);
    this.aisleMaterial.color.copy(p.brand);
    this.gridMaterial.color.copy(p.text4);
    this.borderMaterial.color.copy(p.text4);
    this.edgeMaterial.color.copy(p.text4);
    this.ringMaterial.color.copy(p.danger);
    this.hoverOutline.material.color.copy(p.text1);
    this.selectedOutline.material.color.copy(p.brand);
  }

  applyRackColors() {
    if (!this.palette) return;
    const p = this.palette;
    this.records.forEach((record, id) => {
      const view = record.view;
      const status = view ? view.status : 'normal';

      const color = record.material.color;
      // 正常机柜比地面亮一档：暗色主题下表面色过黑，直接铺会糊在地面里
      color.copy(p.surface3).lerp(p.text2, 0.62);
      if (status === 'warning') color.lerp(p.warn, 0.58);
      else if (status === 'critical') color.lerp(p.danger, 0.7);
      else if (status === 'offline') color.copy(p.surface2);

      // 选中机柜时其余机柜压暗：不靠透明度，16 台半透明机柜会叠成一片玻璃
      const dimmed = this.selectedId && this.selectedId !== id;
      if (dimmed) color.lerp(p.bg, 0.4);

      const opacity = status === 'offline' ? 0.4 : 1;
      record.material.opacity = opacity;
      record.material.transparent = opacity < 1;
      record.material.depthWrite = true;
    });
  }

  updateRings() {
    let anyCritical = false;
    this.records.forEach((record) => {
      const critical = record.view ? record.view.status === 'critical' : false;
      record.ring.visible = critical;
      if (critical) anyCritical = true;
    });
    this.pulseActive = anyCritical && !this.reducedMotion;
    // 关闭呼吸动画时保留静态光环，状态信息不能丢
    if (!this.pulseActive) this.ringMaterial.opacity = 0.5;
  }

  applyOutline(line, id, colorKey) {
    const record = id ? this.records.get(id) : null;
    if (!record || !record.view) {
      line.visible = false;
      return;
    }
    line.position.copy(record.mesh.position);
    if (this.palette && this.palette[colorKey]) line.material.color.copy(this.palette[colorKey]);
    line.visible = true;
  }

  // ---------- 渲染循环 ----------

  invalidate() {
    this.schedule();
  }

  schedule() {
    if (this.rafId != null) return;
    this.rafId = requestAnimationFrame(this.loop);
  }

  loop = (now) => {
    this.rafId = null;
    let active = false;
    if (this.paletteTo) {
      this.stepPalette(now);
      active = true;
    }
    if (this.pulseActive) {
      this.stepPulse(now);
      active = true;
    }
    this.renderer.render(this.scene, this.camera);
    if (active) this.schedule();
  };

  stepPalette(now) {
    const progress = Math.min(1, (now - this.paletteStart) / PALETTE_MS);
    Object.entries(this.paletteTo).forEach(([key, target]) => {
      const start = this.paletteFrom[key] || target;
      if (!this.palette[key]) this.palette[key] = target.clone();
      this.palette[key].copy(start).lerp(target, progress);
    });
    this.applyStaticColors();
    this.applyRackColors();
    if (progress >= 1) {
      this.paletteFrom = null;
      this.paletteTo = null;
      return false;
    }
    return true;
  }

  stepPulse(now) {
    const phase = (now % PULSE_MS) / PULSE_MS;
    const wave = 0.5 - 0.5 * Math.cos(phase * Math.PI * 2);
    this.ringMaterial.opacity = 0.22 + wave * 0.4;
  }

  // ---------- 交互 ----------

  onPointerMove(event) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    this.pointer.set(
      ((event.clientX - rect.left) / rect.width) * 2 - 1,
      -((event.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hit = this.raycaster.intersectObjects(this.rackMeshes, false)[0];
    const id = hit ? hit.object.userData.rackId : null;
    if (id === this.hoveredId) return;

    this.hoveredId = id;
    this.renderer.domElement.style.cursor = id ? 'pointer' : 'default';
    this.applyOutline(this.hoverOutline, id, 'text1');
    this.emitHover();
    this.invalidate();
  }

  onPointerLeave() {
    if (!this.hoveredId) return;
    this.hoveredId = null;
    this.renderer.domElement.style.cursor = 'default';
    this.hoverOutline.visible = false;
    this.emitHover();
    this.invalidate();
  }

  // 标签用 HTML 渲染：文字始终清晰，且天然跟随主题与页面缩放
  emitHover() {
    if (!this.hoveredId) {
      this.onHover(null, 0, 0);
      return;
    }
    const record = this.records.get(this.hoveredId);
    if (!record || !record.view) {
      this.onHover(null, 0, 0);
      return;
    }
    const point = new THREE.Vector3(
      record.mesh.position.x,
      RACK_H + 0.06,
      record.mesh.position.z,
    ).project(this.camera);
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    this.onHover(record.view, (point.x * 0.5 + 0.5) * width, (-point.y * 0.5 + 0.5) * height);
  }

  // ---------- 相机与尺寸 ----------

  resize() {
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (!width || !height) return;
    this.renderer.setSize(width, height, false);
    this.fitCamera(width, height);
    this.emitAnchors(width, height);
    if (this.hoveredId) this.emitHover();
    this.invalidate();
  }

  fitCamera(width, height) {
    const aspect = width / height;
    const center = new THREE.Vector3(0, RACK_H * 0.42, 0);
    this.camera.position.copy(center).addScaledVector(CAMERA_DIR, 30);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(center);
    this.camera.updateMatrixWorld(true);

    // 把场地包围盒的 8 个角投影到相机空间，取投影范围决定正交视锥大小
    const box = new THREE.Box3(
      new THREE.Vector3(-GROUND_W / 2, 0, -GROUND_D / 2),
      new THREE.Vector3(GROUND_W / 2, RACK_H + 0.35, GROUND_D / 2),
    );
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    const temp = new THREE.Vector3();
    for (let i = 0; i < 8; i += 1) {
      temp.set(
        i & 1 ? box.max.x : box.min.x,
        i & 2 ? box.max.y : box.min.y,
        i & 4 ? box.max.z : box.min.z,
      );
      temp.applyMatrix4(this.camera.matrixWorldInverse);
      minX = Math.min(minX, temp.x);
      maxX = Math.max(maxX, temp.x);
      minY = Math.min(minY, temp.y);
      maxY = Math.max(maxY, temp.y);
    }

    // 1.35 的留白：场地约占画布 70%，给标签和描边留出余量
    const pad = 1.35;
    let halfH = ((maxY - minY) * pad) / 2;
    let halfW = ((maxX - minX) * pad) / 2;
    if (halfW < halfH * aspect) halfW = halfH * aspect;
    else halfH = halfW / aspect;

    // 视锥中心对齐投影中心：沿相机局部 X / Y 平移，不改变观察方向
    const m = this.camera.matrixWorld.elements;
    const right = new THREE.Vector3(m[0], m[1], m[2]);
    const up = new THREE.Vector3(m[4], m[5], m[6]);
    this.camera.position
      .addScaledVector(right, (minX + maxX) / 2)
      .addScaledVector(up, (minY + maxY) / 2);

    this.camera.left = -halfW;
    this.camera.right = halfW;
    this.camera.top = halfH;
    this.camera.bottom = -halfH;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld(true);
  }

  // 排与冷通道的注记由 HTML 渲染，这里只负责把世界坐标投影成画布坐标
  emitAnchors(width, height) {
    const list = [
      { text: 'A 排', position: new THREE.Vector3(-3.05, 2.25, -1.2) },
      { text: 'B 排', position: new THREE.Vector3(-3.05, 2.25, 1.2) },
      { text: '冷通道 1200mm', position: new THREE.Vector3(3.35, 0.35, 0) },
    ];
    const points = list.map(({ text, position }) => {
      const p = position.clone().project(this.camera);
      return {
        text,
        x: (p.x * 0.5 + 0.5) * width,
        y: (-p.y * 0.5 + 0.5) * height,
      };
    });
    this.onAnchors(points);
  }

  // ---------- 销毁 ----------

  dispose() {
    if (this.rafId != null) cancelAnimationFrame(this.rafId);
    this.rafId = null;
    if (this.resizeObserver) this.resizeObserver.disconnect();

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('pointermove', this.handleMove);
    canvas.removeEventListener('pointerleave', this.handleLeave);
    canvas.removeEventListener('click', this.handleClick);

    this.scene.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
      if (child.material) {
        if (Array.isArray(child.material)) child.material.forEach((item) => item.dispose());
        else child.material.dispose();
      }
    });

    this.renderer.dispose();
    if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
    this.records.clear();
    this.rackMeshes = [];
    this.palette = null;
  }
}
