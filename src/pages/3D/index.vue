<template>
  <!--
    程序化城市页面（模块说明见 ./README.md）
    本文件只负责"编排"：调用生成管线、挂载/释放渲染层、驱动动画与相机、处理拾取与图层。
    生成算法在 common/generator，着色器与几何在 common/render，这里不写其中任何一类代码。
  -->
  <!-- 本页不套 MenuLayout：三维场景需要铺满整个窗口，左侧菜单会挤压画布 -->
  <div class="city-page">
    <div
      ref="canvasHost"
      class="canvas-host"
      @pointerdown="handlePointerDown"
      @click="handleCanvasClick"
    ></div>

    <ControlPanel
      v-model:seed="seed"
      v-model:hour="hour"
      v-model:water-animated="waterAnimated"
      v-model:reflection-enabled="waterReflectionEnabled"
      :hour-label="hourLabel"
      :generating="generating"
      :layers="layers"
      :presets="presets"
      @regenerate="generate"
      @random-seed="randomSeed"
      @toggle-layer="toggleLayer"
      @preset="applyPreset"
    />

    <StatsHud
      :stats="stats"
      :land-use-rows="landUseRows"
      :notes="notes"
      :backend="backend"
    />

    <!-- 建筑拾取信息卡：只展示生成层已有的字段，不现算 -->
    <div v-if="picked" class="building-card">
      <button type="button" class="card-close" @click="picked = null">×</button>
      <div class="card-title">
        建筑 {{ picked.id.replace('building-', '#') }}
        <em v-if="picked.landmark">地标</em>
      </div>
      <div class="card-row">
        <span>用地</span>
        <b>
          <i :style="{ backgroundColor: picked.landUseColor }"></i>
          {{ picked.landUseName }}
        </b>
      </div>
      <div class="card-row">
        <span>层数 / 高度</span>
        <b>{{ picked.floors }} 层 · {{ picked.height }} m</b>
      </div>
      <div class="card-row"><span>体量原型</span><b>{{ picked.prototype }}</b></div>
      <div class="card-row"><span>立面</span><b>{{ picked.facade }}</b></div>
    </div>

    <div v-if="generating" class="loading-mask">生成中…</div>
    <div v-if="errorMessage" class="error-mask">{{ errorMessage }}</div>

    <!-- 本页不套 MenuLayout，没有侧边栏可以切页，这里补一个返回入口 -->
    <button type="button" class="back-link" @click="goHome">← 返回首页</button>
  </div>
</template>

<script setup name="3D">
  import { ref, reactive, computed, watch, onMounted, onUnmounted, nextTick } from 'vue';
  import { Raycaster, Vector2 } from 'three/webgpu';
  import { Scene3D } from './common/classes/Scene3D.js';
  import { DEFAULT_CITY_OPTIONS } from './common/data/dataSource.js';
  import { generateCity, disposeCityWorker } from './common/data/cityWorkerClient.js';
  import {
    LAND_USE_COLORS,
    LAND_USE_META,
    LAND_USE_ORDER,
  } from './common/generator/landUse.js';
  import { TerrainMesh } from './common/render/TerrainMesh.js';
  import { WaterSurface } from './common/render/WaterSurface.js';
  import { WaterReflection } from './common/render/WaterReflection.js';
  import { RoadMeshBuilder } from './common/render/RoadMeshBuilder.js';
  import { BlockMeshBuilder } from './common/render/BlockMeshBuilder.js';
  import { BuildingMesh } from './common/render/BuildingMesh.js';
  import { RooftopMesh } from './common/render/RooftopMesh.js';
  import { TreeMesh } from './common/render/TreeMesh.js';
  import { StreetLightMesh } from './common/render/StreetLightMesh.js';
  import { BridgeMesh } from './common/render/BridgeMesh.js';
  import ControlPanel from './components/ControlPanel.vue';
  import StatsHud from './components/StatsHud.vue';

  const canvasHost = ref(null);
  const seed = ref(DEFAULT_CITY_OPTIONS.seed);
  const generating = ref(false);
  const errorMessage = ref('');
  // 实际使用的渲染后端：webgpu / webgl（WebGPU 不可用时自动回落）
  const backend = ref('webgpu');
  // 一天中的时刻（小时）与水面动画开关
  const hour = ref(15);
  const waterAnimated = ref(true);
  const waterReflectionEnabled = ref(true);

  // 图层可见性。用户开关与距离 LOD 共同决定最终 visible
  const layers = reactive([
    { key: 'buildings', label: '建筑', visible: true },
    { key: 'rooftops', label: '屋顶设备', visible: true },
    { key: 'trees', label: '植被', visible: true },
    { key: 'streetLights', label: '路灯', visible: true },
    { key: 'bridges', label: '桥梁', visible: true },
  ]);

  // 机位预设：名字即视角意图，坐标按 2km 世界半径给
  const presets = [
    { key: 'overview', label: '总览' },
    { key: 'core', label: '核心区' },
    { key: 'river', label: '河道' },
    { key: 'skyline', label: '天际线' },
  ];
  const CAMERA_PRESETS = {
    overview: { position: [560, 620, 760], target: [0, 30, 0] },
    core: { position: [240, 260, 320], target: [0, 40, 0] },
    river: { position: [120, 150, 430], target: [0, 15, 0] },
    skyline: { position: [-380, 190, 620], target: [0, 60, 0] },
  };

  // 距离 LOD：远景里屋顶设备与树最多一两像素，继续画只是浪费
  const LOD_ROOFTOP_DISTANCE = 900;
  const LOD_TREE_DISTANCE = 1800;
  const LOD_LIGHT_DISTANCE = 2400;

  const FACADE_LABELS = ['玻璃幕墙', '横条窗', '点窗'];

  const picked = ref(null);
  const raycaster = new Raycaster();
  const pointer = new Vector2();
  let pointerDownX = 0;
  let pointerDownY = 0;
  // lotId → 用地代码，拾取时查表
  let lotLandUse = new Map();

  // 本页没有侧边栏导航，用一个固定的返回入口回首页
  const router = useRouter();
  const goHome = () => router.push('/home');

  // 生成统计与渲染统计分开存：前者来自数据层，后者来自 renderer.info
  const stats = ref({
    elapsedMs: 0,
    vertexCount: 0,
    triangles: 0,
    drawCalls: 0,
    nodeCount: 0,
    roadCount: 0,
    bridgeCount: 0,
    junctionCount: 0,
    blockCount: 0,
    lotCount: 0,
    buildingCount: 0,
    buildingBatchCount: 0,
    buildingMaxHeight: 0,
    landmarkCount: 0,
    rooftopPropCount: 0,
    streetTreeCount: 0,
    parkTreeCount: 0,
    streetLightCount: 0,
    pierCount: 0,
    railingPostCount: 0,
    landUseCounts: {},
    landUseRatios: {},
  });
  const notes = ref({
    terrain: '',
    waterway: '',
    waterLevel: '',
    landUse: '',
    vegetation: '',
    bridge: '',
  });

  /** 用地构成图例：色值与地块面色同源，比例按面积口径 */
  const landUseRows = computed(() =>
    LAND_USE_ORDER.map((code) => ({
      code,
      name: LAND_USE_META[code].name,
      color: LAND_USE_COLORS[code],
      ratio: Math.round((stats.value.landUseRatios?.[code] || 0) * 100),
    }))
  );

  let scene3D = null;
  let terrainMesh = null;
  let waterSurface = null;
  let waterReflection = null;
  let removeReflectionHook = null;
  let roadMeshBuilder = null;
  let blockMeshBuilder = null;
  let buildingMesh = null;
  let rooftopMesh = null;
  let treeMesh = null;
  let streetLightMesh = null;
  let bridgeMesh = null;

  /** 时段标签：15.5 → 15:30 */
  const hourLabel = computed(() => {
    const h = Math.floor(hour.value);
    const m = Math.round((hour.value - h) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  });

  let waterAnimationHandle = null;
  let waterElapsed = 0;
  let lastWaterFrame = 0;

  // 建筑入场动画：独立的短生命周帧循环，结束后自动停
  let introHandle = null;
  let introLastFrame = 0;
  let buildingIntroActive = false;

  /**
   * 建筑入场动画
   *
   * 为什么不用 CSS / 遮罩：动画改的是实例矩阵本身，
   * 阴影、拾取、LOD 全都自动跟着楼体走，不需要额外同步。
   * 屋顶设备在楼体升完之前不出现，否则会悬在半空。
   */
  function startBuildingIntro() {
    if (!buildingMesh) return;
    buildingMesh.playIntro({ duration: 1.3, stagger: 0.5 });
    buildingIntroActive = true;
    if (rooftopMesh) rooftopMesh.object3d.visible = false;
    scene3D?.setContinuous(true);
    introLastFrame = performance.now();

    const tick = (now) => {
      const delta = Math.min(0.1, (now - introLastFrame) / 1000);
      introLastFrame = now;
      const active = buildingMesh?.advanceIntro(delta) ?? false;
      scene3D?.invalidate();

      if (active) {
        introHandle = requestAnimationFrame(tick);
        return;
      }

      introHandle = null;
      buildingIntroActive = false;
      // 楼体结束后按图层与距离恢复屋顶设备
      applyVisibility();
      // 水面动画没开时，把持续渲染关掉，回到静止停帧
      if (!waterAnimated.value) scene3D?.setContinuous(false);
    };

    introHandle = requestAnimationFrame(tick);
  }

  function stopBuildingIntro() {
    if (introHandle) cancelAnimationFrame(introHandle);
    introHandle = null;
    buildingIntroActive = false;
  }

  /**
   * 水面动画驱动
   * 用 rAF 自己控节奏而不是让渲染器全速跑：水面波纹 30fps 足够，
   * GPU 占用减半，且不影响相机交互（交互仍会唤醒帧循环）。
   */
  function startWaterAnimation() {
    if (waterAnimationHandle || !scene3D) return;
    scene3D.setContinuous(true);
    lastWaterFrame = performance.now();

    const tick = (now) => {
      waterAnimationHandle = requestAnimationFrame(tick);
      if (now - lastWaterFrame < 1000 / 30) return;
      const delta = Math.min(0.1, (now - lastWaterFrame) / 1000);
      lastWaterFrame = now;
      waterElapsed += delta;
      if (waterSurface?.advance(waterElapsed)) {
        scene3D.invalidate();
      }
    };

    waterAnimationHandle = requestAnimationFrame(tick);
  }

  function stopWaterAnimation() {
    if (waterAnimationHandle) cancelAnimationFrame(waterAnimationHandle);
    waterAnimationHandle = null;
    scene3D?.setContinuous(false);
  }

  function syncWaterAnimation() {
    if (waterAnimated.value) startWaterAnimation();
    else stopWaterAnimation();
  }

  // 组件只负责发事件，副作用集中在这里：时段变了就同步光照，开关变了就启停动画
  watch(hour, () => applyTimeOfDay());
  watch(waterAnimated, () => syncWaterAnimation());
  watch(waterReflectionEnabled, (enabled) => {
    waterSurface?.setReflectionEnabled(enabled);
    waterReflection?.setEnabled(enabled);
    scene3D?.invalidate();
  });

  /** 把时段同步给场景光照、水面高光与各材质的夜间发光 */
  function applyTimeOfDay() {
    if (!scene3D) return;
    const direction = scene3D.setTimeOfDay(hour.value);
    const night = scene3D.nightFactor;
    waterSurface?.setSunDirection(direction.x, direction.y, direction.z);
    waterSurface?.setNightFactor(night);
    buildingMesh?.setNightFactor(night);
    streetLightMesh?.setNightFactor(night);
  }

  /** 用户开关 + 距离 LOD 一起决定最终可见性 */
  function applyVisibility() {
    if (!scene3D) return;

    const layerVisible = (key) => layers.find((item) => item.key === key)?.visible ?? true;
    const distance = scene3D.getViewDistance();

    if (buildingMesh) buildingMesh.object3d.visible = layerVisible('buildings');
    if (rooftopMesh) {
      // 入场动画期间强制隐藏，避免屋顶设备悬在还没升起的楼体上方
      rooftopMesh.object3d.visible =
        !buildingIntroActive &&
        layerVisible('rooftops') &&
        distance < LOD_ROOFTOP_DISTANCE;
    }
    if (treeMesh) {
      treeMesh.object3d.visible = layerVisible('trees') && distance < LOD_TREE_DISTANCE;
    }
    if (streetLightMesh) {
      streetLightMesh.object3d.visible =
        layerVisible('streetLights') && distance < LOD_LIGHT_DISTANCE;
    }
    if (bridgeMesh) bridgeMesh.object3d.visible = layerVisible('bridges');

    scene3D.invalidate();
  }

  function toggleLayer(key) {
    const layer = layers.find((item) => item.key === key);
    if (!layer) return;
    layer.visible = !layer.visible;
    applyVisibility();
  }

  function applyPreset(key) {
    const preset = CAMERA_PRESETS[key];
    if (!preset || !scene3D) return;
    scene3D.moveCamera(preset);
  }

  function handlePointerDown(event) {
    pointerDownX = event.clientX;
    pointerDownY = event.clientY;
  }

  /**
   * 点击拾取建筑
   * 必须排除"拖动后松手"：否则每次旋转镜头都会弹出一栋楼
   */
  function handleCanvasClick(event) {
    if (!scene3D || !buildingMesh) return;
    if (Math.hypot(event.clientX - pointerDownX, event.clientY - pointerDownY) > 5) return;
    if (layers.find((item) => item.key === 'buildings')?.visible === false) return;

    const host = canvasHost.value;
    if (!host) return;
    const rect = host.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(pointer, scene3D.camera);
    const hits = raycaster.intersectObjects(buildingMesh.getPickables(), false);
    if (!hits.length) {
      picked.value = null;
      return;
    }

    const hit = hits[0];
    const building = hit.object.userData.buildings?.[hit.instanceId];
    if (!building) {
      picked.value = null;
      return;
    }

    const landUse = lotLandUse.get(building.lotId);
    const meta = landUse ? LAND_USE_META[landUse] : null;
    picked.value = {
      id: building.id,
      floors: building.floors,
      height: Math.round(building.height),
      prototype: building.prototype,
      facade: FACADE_LABELS[building.facade] || '未知',
      landmark: building.landmark,
      landUseName: meta?.name || '未标注',
      landUseColor: landUse ? LAND_USE_COLORS[landUse] : '#6b7280',
    };
  }

  /** 清空上一份地形、水面、路网、街区与建筑，避免切种子后残留 */
  function disposeCity() {
    if (bridgeMesh) {
      scene3D.scene.remove(bridgeMesh.object3d);
      bridgeMesh.dispose();
      bridgeMesh = null;
    }
    if (streetLightMesh) {
      scene3D.scene.remove(streetLightMesh.object3d);
      streetLightMesh.dispose();
      streetLightMesh = null;
    }
    if (treeMesh) {
      scene3D.scene.remove(treeMesh.object3d);
      treeMesh.dispose();
      treeMesh = null;
    }
    if (rooftopMesh) {
      scene3D.scene.remove(rooftopMesh.object3d);
      rooftopMesh.dispose();
      rooftopMesh = null;
    }
    if (buildingMesh) {
      scene3D.scene.remove(buildingMesh.object3d);
      buildingMesh.dispose();
      buildingMesh = null;
    }
    if (blockMeshBuilder) {
      scene3D.scene.remove(blockMeshBuilder.object3d);
      blockMeshBuilder.dispose();
      blockMeshBuilder = null;
    }
    if (roadMeshBuilder) {
      scene3D.scene.remove(roadMeshBuilder.object3d);
      roadMeshBuilder.dispose();
      roadMeshBuilder = null;
    }
    if (waterSurface) {
      scene3D.scene.remove(waterSurface.object3d);
      waterReflection?.setWaterObjects([]);
      waterSurface.dispose();
      waterSurface = null;
    }
    if (terrainMesh) {
      scene3D.scene.remove(terrainMesh.object3d);
      terrainMesh.dispose();
      terrainMesh = null;
    }
  }

  /** 读取上一帧的渲染统计 */
  function refreshRenderStats() {
    if (!scene3D) return;
    const renderStats = scene3D.getRenderStats();
    stats.value = { ...stats.value, ...renderStats };
  }

  /** 按当前种子生成一份城市数据并上屏 */
  async function generate() {
    if (!scene3D || generating.value) return;

    // 上一次入场动画可能还在跑，先停掉再换城
    stopBuildingIntro();
    generating.value = true;
    // 让出一帧，让「生成中」提示先画出来
    await nextTick();

    try {
      disposeCity();
      picked.value = null;

      const city = await generateCity({ seed: seed.value, tileId: 'tile-0' });
      lotLandUse = new Map(city.lots.map((lot) => [lot.id, lot.landUse]));

      terrainMesh = new TerrainMesh();
      scene3D.scene.add(terrainMesh.build(city));

      waterSurface = new WaterSurface();
      scene3D.scene.add(waterSurface.build(city, { reflection: waterReflection }));
      waterSurface.setReflectionEnabled(waterReflectionEnabled.value);
      // 水面建好之后再同步太阳方向，否则高光方向会停留在默认值
      applyTimeOfDay();

      roadMeshBuilder = new RoadMeshBuilder();
      scene3D.scene.add(roadMeshBuilder.build(city));

      // 桥梁结构紧跟道路：桥墩、栏杆、驳岸都复用道路中心线与桥面高程
      bridgeMesh = new BridgeMesh();
      scene3D.scene.add(bridgeMesh.build(city));

      blockMeshBuilder = new BlockMeshBuilder();
      scene3D.scene.add(blockMeshBuilder.build(city));

      // 建筑在台地之后再挂，保证体量坐在台面上（渲染顺序由深度决定，不依赖添加顺序）
      buildingMesh = new BuildingMesh();
      scene3D.scene.add(buildingMesh.build(city));

      // 屋顶设备必须排在建筑之后构建：它依赖地标拉高后的最终高度与原型
      rooftopMesh = new RooftopMesh();
      scene3D.scene.add(rooftopMesh.build(city));

      // 植被与街具最后挂：数据已在生成层算好，只依赖道路与绿地地块
      treeMesh = new TreeMesh();
      scene3D.scene.add(treeMesh.build(city));

      streetLightMesh = new StreetLightMesh();
      scene3D.scene.add(streetLightMesh.build(city));

      // 雾与阴影范围随世界尺度调整
      scene3D.applyWorldScale(city.halfSize);

      // 建筑与路灯此时才建好，需要把当前时段（可能是夜景）补同步一次
      applyTimeOfDay();

      notes.value = city.providers.notes;
      stats.value = {
        elapsedMs: city.stats.elapsedMs,
        vertexCount: city.stats.vertexCount,
        triangles: city.stats.triangleCount,
        drawCalls: 0,
        nodeCount: city.stats.nodeCount,
        roadCount: city.stats.roadCount,
        bridgeCount: city.stats.bridgeCount,
        junctionCount: city.stats.junctionCount,
        blockCount: city.stats.blockCount,
        lotCount: city.stats.lotCount,
        buildingCount: city.stats.buildingCount,
        // 建筑批次数来自渲染层：原型有多少种，就有多少个 InstancedMesh
        buildingBatchCount: buildingMesh.getBatchSummary().batchCount,
        buildingMaxHeight: city.stats.buildingMaxHeight,
        landmarkCount: city.stats.landmarkCount,
        rooftopPropCount: city.stats.rooftopPropCount,
        streetTreeCount: city.stats.streetTreeCount,
        parkTreeCount: city.stats.parkTreeCount,
        streetLightCount: city.stats.streetLightCount,
        pierCount: city.stats.pierCount,
        railingPostCount: city.stats.railingPostCount,
        landUseCounts: city.stats.landUseCounts,
        landUseRatios: city.stats.landUseRatios,
      };

      applyVisibility();
      startBuildingIntro();
      scene3D.invalidate();
      // 等渲染帧结束后再取 renderer.info
      requestAnimationFrame(refreshRenderStats);

      // 水面动画在数据就绪后再启动，避免对空场景空转
      if (waterAnimated.value) startWaterAnimation();
    } catch (error) {
      console.error('[3D] 生成失败:', error);
      errorMessage.value = `生成失败：${error?.message || error}`;
    } finally {
      generating.value = false;
    }
  }

  /** 换一个种子，便于对比形态 */
  function randomSeed() {
    seed.value = Math.floor(Math.random() * 999999) + 1;
    generate();
  }

  onMounted(async () => {
    if (!canvasHost.value) return;

    // 小屏 / 低配设备的降级：像素比与阴影贴图各降一档，默认关掉水面动画
    const compact = window.matchMedia('(max-width: 768px)').matches;
    if (compact) waterAnimated.value = false;

    try {
      // 渲染器初始化是异步的（要等 GPU 适配器就绪），必须 await
      scene3D = new Scene3D(
        canvasHost.value,
        compact ? { pixelRatio: 1.25, shadowMapSize: 1024 } : {}
      );
      await scene3D.init();
      backend.value = scene3D.backend;
      // 视角变化时按距离收放远景图层
      scene3D.controls.addEventListener('change', applyVisibility);

      // 平面反射要在主渲染之前更新反射贴图，挂到场景壳的渲染前回调上
      waterReflection = new WaterReflection({
        renderer: scene3D.renderer,
        scene: scene3D.scene,
        camera: scene3D.camera,
      });
      waterReflection.setEnabled(waterReflectionEnabled.value);
      removeReflectionHook = scene3D.addBeforeRender(() => waterReflection?.update());
    } catch (error) {
      console.error('[3D] 渲染器初始化失败:', error);
      errorMessage.value = '当前环境不支持 WebGPU 或 WebGL2，无法渲染三维场景';
      scene3D = null;
      return;
    }

    await generate();
  });

  onUnmounted(() => {
    // 先停动画与内容，再释放反射、场景壳与 Worker
    stopBuildingIntro();
    stopWaterAnimation();
    removeReflectionHook?.();
    removeReflectionHook = null;
    waterReflection?.dispose();
    waterReflection = null;
    disposeCityWorker();
    if (scene3D) {
      disposeCity();
      scene3D.dispose();
      scene3D = null;
    }
  });
</script>

<style lang="scss" scoped>
  .city-page {
    position: relative;
    width: 100%;
    height: 100%;
    // 全屏铺满，不再保留内边距与滚动
    overflow: hidden;
    background: #cadbe8;
  }

  .canvas-host {
    position: absolute;
    inset: 0;
    // 全屏后不需要圆角与投影
    overflow: hidden;

    :deep(canvas) {
      display: block;
      width: 100%;
      height: 100%;
    }
  }

  .building-card {
    position: absolute;
    left: 16px;
    bottom: 16px;
    width: 248px;
    padding: 12px 14px;
    border-radius: 10px;
    background: rgba(14, 22, 30, 0.88);
    backdrop-filter: blur(8px);
    color: #e6edf3;
    font-size: 12px;
    line-height: 1.7;
    user-select: none;
  }

  .card-close {
    position: absolute;
    top: 6px;
    right: 8px;
    border: none;
    background: transparent;
    color: #9fb0bf;
    font-size: 16px;
    line-height: 1;
    cursor: pointer;

    &:hover {
      color: #fff;
    }
  }

  .card-title {
    margin-bottom: 6px;
    font-size: 13px;
    font-weight: 600;
    color: #fff;

    em {
      margin-left: 6px;
      padding: 1px 5px;
      border-radius: 3px;
      background: rgba(201, 166, 63, 0.24);
      color: #e8c96a;
      font-size: 10px;
      font-style: normal;
      font-weight: 500;
    }
  }

  .card-row {
    display: flex;
    justify-content: space-between;
    color: #9fb0bf;

    b {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      color: #fff;
      font-weight: 500;

      i {
        width: 8px;
        height: 8px;
        border-radius: 2px;
      }
    }
  }

  .loading-mask,
  .error-mask {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    background: rgba(12, 20, 28, 0.55);
    color: #fff;
    font-size: 14px;
    letter-spacing: 1px;
  }

  .error-mask {
    background: rgba(120, 32, 32, 0.72);
  }

  .back-link {
    position: absolute;
    top: 16px;
    right: 16px;
    // 与左侧控制面板同一视觉语言
    padding: 8px 14px;
    border: 1px solid rgba(255, 255, 255, 0.18);
    border-radius: 999px;
    background: rgba(14, 22, 30, 0.82);
    backdrop-filter: blur(8px);
    color: #e6edf3;
    font-size: 12px;
    cursor: pointer;
    transition:
      background-color 0.2s,
      border-color 0.2s;

    &:hover {
      background: rgba(30, 45, 60, 0.92);
      border-color: rgba(255, 255, 255, 0.34);
    }
  }
</style>
