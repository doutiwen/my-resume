<template>
  <div class="pano-view">
    <div ref="canvasRef" class="pano-view__canvas"></div>

    <section class="pano-view__panel">
      <h2 class="pano-view__title">全景模式 · 原理演示</h2>
      <ul class="pano-view__list">
        <li><b>采集</b>：多镜头全景相机环拍，拼接成一张等距圆柱投影照片</li>
        <li><b>存储</b>：照片按瓦片切分，或用立方体贴图降低单次加载量</li>
        <li><b>渲染</b>：把照片贴到球体内壁，相机固定在球心，旋转视点即可环视</li>
        <li><b>索引</b>：地图上的全景站点坐标 → 对应照片 id，热点负责跳转</li>
      </ul>
      <p class="pano-view__note">当前为程序化生成的示例贴图，并非真实街景覆盖。</p>
    </section>

    <p class="pano-view__hint">拖拽环视 · 滚轮缩放</p>
  </div>
</template>

<script setup>
  import { onBeforeUnmount, onMounted, ref } from 'vue';
  import * as THREE from 'three';

  defineOptions({ name: 'gis-panorama-demo' });

  const canvasRef = ref(null);

  let renderer = null;
  let scene = null;
  let camera = null;
  let sphere = null;
  let frameId = 0;
  let resizeObserver = null;

  let yaw = 0;
  let pitch = 0;
  let dragging = false;
  let lastX = 0;
  let lastY = 0;

  /** 程序化生成一张等距圆柱“全景”贴图，用来说明全景的成像方式 */
  function createPanoramaTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 2048;
    canvas.height = 1024;
    const ctx = canvas.getContext('2d');

    // 天空：顶部深蓝 → 地平线浅色
    const sky = ctx.createLinearGradient(0, 0, 0, 512);
    sky.addColorStop(0, '#0b1c3a');
    sky.addColorStop(0.55, '#2f6ba8');
    sky.addColorStop(1, '#cfe4f4');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, 2048, 512);

    // 地面：从地平线向下逐渐变暗
    const ground = ctx.createLinearGradient(0, 512, 0, 1024);
    ground.addColorStop(0, '#5c6b52');
    ground.addColorStop(1, '#161d17');
    ctx.fillStyle = ground;
    ctx.fillRect(0, 512, 2048, 512);

    // 太阳
    ctx.beginPath();
    ctx.arc(1520, 286, 48, 0, Math.PI * 2);
    ctx.fillStyle = '#ffe9a8';
    ctx.fill();

    // 远山剪影
    ctx.fillStyle = 'rgba(18, 38, 48, 0.55)';
    ctx.beginPath();
    ctx.moveTo(0, 560);
    ctx.lineTo(180, 470);
    ctx.lineTo(360, 545);
    ctx.lineTo(540, 455);
    ctx.lineTo(760, 552);
    ctx.lineTo(980, 470);
    ctx.lineTo(1200, 548);
    ctx.lineTo(1420, 462);
    ctx.lineTo(1660, 550);
    ctx.lineTo(1880, 478);
    ctx.lineTo(2048, 545);
    ctx.lineTo(2048, 620);
    ctx.lineTo(0, 620);
    ctx.closePath();
    ctx.fill();

    // 地平线刻度：帮助观察等距圆柱投影在球面上的拉伸
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 2;
    for (let x = 0; x <= 2048; x += 128) {
      ctx.beginPath();
      ctx.moveTo(x, 500);
      ctx.lineTo(x, 524);
      ctx.stroke();
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  function renderLoop() {
    frameId = requestAnimationFrame(renderLoop);
    if (!renderer || !scene || !camera) return;
    camera.rotation.order = 'YXZ';
    camera.rotation.y = yaw;
    camera.rotation.x = pitch;
    renderer.render(scene, camera);
  }

  function onPointerDown(event) {
    dragging = true;
    lastX = event.clientX;
    lastY = event.clientY;
    event.target.setPointerCapture?.(event.pointerId);
  }

  function onPointerMove(event) {
    if (!dragging) return;
    const dx = event.clientX - lastX;
    const dy = event.clientY - lastY;
    lastX = event.clientX;
    lastY = event.clientY;
    yaw -= dx * 0.004;
    pitch -= dy * 0.004;
    pitch = Math.max(-1.2, Math.min(1.2, pitch));
  }

  function onPointerUp(event) {
    dragging = false;
    event.target.releasePointerCapture?.(event.pointerId);
  }

  function onWheel(event) {
    event.preventDefault();
    if (!camera) return;
    camera.fov = Math.max(40, Math.min(100, camera.fov + Math.sign(event.deltaY) * 3));
    camera.updateProjectionMatrix();
  }

  function mount() {
    const container = canvasRef.value;
    if (!container) return;

    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    container.appendChild(renderer.domElement);

    scene = new THREE.Scene();
    camera = new THREE.PerspectiveCamera(75, width / height, 0.1, 1100);
    camera.position.set(0, 0, 0);

    const geometry = new THREE.SphereGeometry(500, 64, 48);
    const material = new THREE.MeshBasicMaterial({
      map: createPanoramaTexture(),
      side: THREE.BackSide,
    });
    sphere = new THREE.Mesh(geometry, material);
    scene.add(sphere);

    const canvas = renderer.domElement;
    canvas.style.cursor = 'grab';
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });

    renderLoop();

    if (typeof ResizeObserver === 'function') {
      resizeObserver = new ResizeObserver(() => {
        if (!renderer || !camera) return;
        const w = container.clientWidth;
        const h = container.clientHeight;
        if (!w || !h) return;
        renderer.setSize(w, h);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
      });
      resizeObserver.observe(container);
    }
  }

  onMounted(mount);

  onBeforeUnmount(() => {
    cancelAnimationFrame(frameId);
    frameId = 0;
    resizeObserver?.disconnect();
    resizeObserver = null;

    if (renderer) {
      const canvas = renderer.domElement;
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
      canvas.remove();
    }

    sphere?.geometry.dispose();
    sphere?.material?.map?.dispose();
    sphere?.material?.dispose();
    renderer?.dispose();

    sphere = null;
    scene = null;
    camera = null;
    renderer = null;
  });
</script>

<style scoped>
  .pano-view {
    position: absolute;
    inset: 0;
    z-index: 5;
    overflow: hidden;
    background: #050b14;
  }

  .pano-view__canvas {
    position: absolute;
    inset: 0;
  }

  .pano-view__panel {
    position: absolute;
    top: 16px;
    left: 16px;
    z-index: 2;
    width: min(288px, calc(100vw - 32px));
    padding: 12px 14px;
    border-radius: 10px;
    background: rgba(15, 23, 42, 0.72);
    box-shadow: 0 8px 28px rgba(0, 0, 0, 0.35);
    color: #e2e8f0;
    backdrop-filter: blur(6px);
  }

  .pano-view__title {
    margin: 0 0 8px;
    font-size: 13px;
    font-weight: 600;
    color: #7dd3fc;
  }

  .pano-view__list {
    margin: 0;
    padding-left: 16px;
    font-size: 11px;
    line-height: 18px;
    color: #cbd5e1;
  }

  .pano-view__list b {
    color: #f1f5f9;
    font-weight: 600;
  }

  .pano-view__note {
    margin: 8px 0 0;
    font-size: 10px;
    line-height: 16px;
    color: #94a3b8;
  }

  .pano-view__hint {
    position: absolute;
    left: 50%;
    bottom: 14px;
    z-index: 2;
    transform: translateX(-50%);
    margin: 0;
    padding: 4px 10px;
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.55);
    font-size: 11px;
    line-height: 16px;
    color: #e2e8f0;
    white-space: nowrap;
    pointer-events: none;
  }
</style>
