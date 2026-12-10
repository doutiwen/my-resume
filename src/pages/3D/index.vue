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
      @pointermove="handlePointerMove"
      @pointerleave="handlePointerLeave"
      @click="handleCanvasClick"
    ></div>

    <!-- 低空拾取提示：跟随鼠标，不拦截事件 -->
    <div
      v-if="airspaceMode && airspaceHover"
      class="airspace-tooltip"
      :style="{ left: `${airspaceHoverPosition.x}px`, top: `${airspaceHoverPosition.y}px` }"
    >
      {{ airspaceHover }}
    </div>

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
      v-if="!airspaceMode"
      :stats="stats"
      :land-use-rows="landUseRows"
      :notes="notes"
      :backend="backend"
    />

    <!-- 建筑拾取信息卡：只展示生成层已有的字段，不现算 -->
    <div v-if="picked && !airspaceMode" class="building-card">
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

    <AirspaceConsole
      :visible="airspaceMode"
      :network="airspaceNetwork"
      :options="airspaceOptions"
      :simulating="airspaceSimulating"
      :layers="airspaceLayers"
      :planning="airspacePlanning"
      :scenario-a="scenarioA"
      :scenario-b="scenarioB"
      :share-url="shareUrl"
      :incident="activeIncident"
      :impact="incidentImpact"
      :remedies="incidentRemedies"
      :remedy-evaluating="remedyEvaluating"
      @enter="enterAirspaceMode"
      @exit="exitAirspaceMode"
      @update-option="setAirspaceOption"
      @toggle-simulation="toggleAirspaceSimulation"
      @toggle-layer="toggleAirspaceLayer"
      @replan="rebuildAirspaceNetwork"
      @locate-issue="locateAirspaceIssue"
      @save-scenario="saveScenario"
      @clear-scenario="clearScenario"
      @compare="compareOpen = true"
      @export-card="openPlanCard"
      @inject-incident="injectIncident"
      @clear-incident="clearIncident"
      @evaluate-remedies="evaluateRemedies"
      @apply-remedy="applyRemedy"
    />

    <ScenarioCompare
      v-if="compareOpen"
      :scenario-a="scenarioA"
      :scenario-b="scenarioB"
      @close="compareOpen = false"
    />

    <PlanCardModal
      :visible="planCardOpen"
      :network="airspaceNetwork"
      :city="cityData"
      :seed="seed"
      @close="planCardOpen = false"
    />

    <AirspaceDetail
      v-if="airspaceMode && airspaceSelection"
      :selection="airspaceSelection"
      :network="airspaceNetwork"
      @close="clearAirspaceSelection"
      @locate="locateAirspaceSelection"
    />

    <div v-if="generating" class="loading-mask">生成中…</div>
    <div v-if="errorMessage" class="error-mask">{{ errorMessage }}</div>

    <!-- 本页不套 MenuLayout，没有侧边栏可以切页，这里补一个返回入口 -->
    <button type="button" class="back-link" @click="goHome">← 返回首页</button>
  </div>
</template>

<script setup name="3D">
  import { ref, shallowRef, reactive, computed, watch, onMounted, onUnmounted, nextTick } from 'vue';
  import { Raycaster, Vector2 } from 'three/webgpu';
  import { Scene3D } from './common/classes/Scene3D.js';
  import { DEFAULT_CITY_OPTIONS } from './common/data/dataSource.js';
  import { generateCity, disposeCityWorker } from './common/data/cityWorkerClient.js';
  import {
    LAND_USE_COLORS,
    LAND_USE_META,
    LAND_USE_ORDER,
  } from './common/generator/landUse.js';
  import {
    createLowAltitudeNetwork,
    DEFAULT_LOW_ALTITUDE_OPTIONS,
  } from './common/lowAltitude/network.js';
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
  import { AirspaceOverlay } from './common/render/AirspaceOverlay.js';
  import { DroneFleet } from './common/render/DroneFleet.js';
  import {
    createTemporaryNoFlyZone,
    createTemporaryAltitudeLimit,
    createStationFailureIncident,
    toIncidentOptions,
    diffNetworks,
  } from './common/lowAltitude/incidents.js';
  import { suggestRemedies } from './common/lowAltitude/remedies.js';
  import ControlPanel from './components/ControlPanel.vue';
  import StatsHud from './components/StatsHud.vue';
  import AirspaceConsole from './components/AirspaceConsole.vue';
  import AirspaceDetail from './components/AirspaceDetail.vue';
  import { createScenarioSnapshot } from './common/analysis/scenario.js';
  import ScenarioCompare from './components/ScenarioCompare.vue';
  import PlanCardModal from './components/PlanCardModal.vue';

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

  // ---- 低空规划模式 ----
  // 城市浏览 / 低空网络是两种工作模式：低空模式下隐藏城市统计，显示航路与审批
  const airspaceMode = ref(false);
  const airspacePlanning = ref(false);
  const airspaceSimulating = ref(true);
  // 网络数据较大，不做深层响应式；面板只读顶层字段
  const airspaceNetwork = shallowRef(null);
  const airspaceOptions = reactive({
    stationCount: DEFAULT_LOW_ALTITUDE_OPTIONS.stationCount,
    layerAGL: DEFAULT_LOW_ALTITUDE_OPTIONS.layerAGL,
    demandCount: DEFAULT_LOW_ALTITUDE_OPTIONS.demandCount,
  });
  const airspaceLayers = reactive({
    routes: true,
    stations: true,
    drones: true,
    noFly: true,
    demand: true,
  });

  // 方案 A/B：只在点击保存时固化快照，后续调参重规划不会覆盖已存方案
  const scenarioA = shallowRef(null);
  const scenarioB = shallowRef(null);
  const compareOpen = ref(false);
  const planCardOpen = ref(false);

  // 事件演练：前后网络都留引用，diff 依赖事件前那份；换城时必须清空
  const activeIncident = ref(null);
  const incidentImpact = ref(null);
  const incidentRemedies = ref(null);
  const remedyEvaluating = ref(false);
  let incidentBeforeNetwork = null;

  // 低空拾取：悬停提示 + 选中详情
  const airspaceHover = ref('');
  const airspaceHoverPosition = reactive({ x: 0, y: 0 });
  const airspaceSelection = ref(null);
  let airspaceHoveredPick = null;
  let airspaceSelectedPick = null;
  let lastAirspaceHoverAt = 0;

  // 低空模式的独立机位：比城市总览更低，能看清航路与起降点
  const AIRSPACE_CAMERA = {
    position: [580, 420, 700],
    target: [0, 70, 0],
  };

  let cityData = null;
  let airspaceOverlay = null;
  let droneFleet = null;
  let droneHandle = null;
  let droneLastFrame = 0;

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
  const route = useRoute();
  const goHome = () => router.push('/home');

  /**
   * 分享链接只带种子与低空参数，不带规划结果：
   * 结果由同一份确定性管线重算，链接短，且城市与参数天然一致。
   */
  const shareUrl = computed(() => {
    const query = {
      seed: String(seed.value),
      mode: 'airspace',
      agl: String(airspaceOptions.layerAGL),
      stations: String(airspaceOptions.stationCount),
      demand: String(airspaceOptions.demandCount),
    };
    return `${window.location.origin}${router.resolve({ path: route.path, query }).href}`;
  });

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

  // ---- 低空规划模式 ----

  /** 应用低空图层开关 */
  function applyAirspaceLayers() {
    if (airspaceOverlay) {
      airspaceOverlay.setLayer('routes', airspaceLayers.routes);
      airspaceOverlay.setLayer('stations', airspaceLayers.stations);
      airspaceOverlay.setLayer('demand', airspaceLayers.demand);
      airspaceOverlay.setLayer('noFly', airspaceLayers.noFly);
    }
    if (droneFleet) droneFleet.setVisible(airspaceLayers.drones);
    scene3D?.invalidate();
  }

  /** 停止无人机仿真；没有水面动画与入场动画时回到静止停帧 */
  function stopDroneSimulation() {
    if (droneHandle) cancelAnimationFrame(droneHandle);
    droneHandle = null;

    if (!waterAnimated.value && !buildingIntroActive && !introHandle) {
      scene3D?.setContinuous(false);
    }
  }

  /** 启动无人机仿真 */
  function startDroneSimulation() {
    if (droneHandle || !droneFleet || !scene3D) return;
    scene3D.setContinuous(true);
    droneLastFrame = performance.now();

    const tick = (now) => {
      const delta = Math.min(0.1, (now - droneLastFrame) / 1000);
      droneLastFrame = now;
      droneFleet?.advance(delta);
      scene3D?.invalidate();
      droneHandle = requestAnimationFrame(tick);
    };

    droneHandle = requestAnimationFrame(tick);
  }

  /** 释放低空覆盖物与机队 */
  function disposeAirspace() {
    clearAirspaceSelection();
    stopDroneSimulation();

    if (airspaceOverlay) {
      scene3D?.scene.remove(airspaceOverlay.object3d);
      airspaceOverlay.dispose();
      airspaceOverlay = null;
    }
    if (droneFleet) {
      scene3D?.scene.remove(droneFleet.object3d);
      droneFleet.dispose();
      droneFleet = null;
    }

    airspaceNetwork.value = null;
  }

  /** 重新计算并重建低空网络 */
  async function rebuildAirspaceNetwork() {
    if (!scene3D || !cityData || airspacePlanning.value) return;

    airspacePlanning.value = true;
    clearAirspaceSelection();
    // 让「规划中」先画出来，再做同步计算
    await nextTick();

    try {
      stopDroneSimulation();
      if (airspaceOverlay) {
        scene3D.scene.remove(airspaceOverlay.object3d);
        airspaceOverlay.dispose();
        airspaceOverlay = null;
      }
      if (droneFleet) {
        scene3D.scene.remove(droneFleet.object3d);
        droneFleet.dispose();
        droneFleet = null;
      }

      const network = createLowAltitudeNetwork(cityData, {
        stationCount: airspaceOptions.stationCount,
        layerAGL: airspaceOptions.layerAGL,
        demandCount: airspaceOptions.demandCount,
        incidents: toIncidentOptions(activeIncident.value),
      });
      airspaceNetwork.value = network;

      airspaceOverlay = new AirspaceOverlay();
      scene3D.scene.add(airspaceOverlay.build(network));
      airspaceOverlay.object3d.visible = airspaceMode.value;

      droneFleet = new DroneFleet();
      scene3D.scene.add(droneFleet.build(network));
      droneFleet.object3d.visible = airspaceMode.value;

      applyAirspaceLayers();
      if (airspaceMode.value && airspaceSimulating.value) startDroneSimulation();

      // 事件期间任何一次重规划都刷新影响，避免 UI 停在旧 diff 上
      if (activeIncident.value && incidentBeforeNetwork) {
        incidentImpact.value = diffNetworks(incidentBeforeNetwork, network);
      }

      scene3D.invalidate();
    } catch (error) {
      console.error('[3D] 低空网络规划失败:', error);
      errorMessage.value = `低空规划失败：${error?.message || error}`;
    } finally {
      airspacePlanning.value = false;
    }
  }

  function enterAirspaceMode() {
    if (!scene3D || !cityData) return;

    airspaceMode.value = true;
    picked.value = null;
    scene3D.moveCamera(AIRSPACE_CAMERA);

    if (airspaceOverlay) airspaceOverlay.object3d.visible = true;
    if (droneFleet) droneFleet.object3d.visible = airspaceLayers.drones;

    if (airspaceNetwork.value) {
      applyAirspaceLayers();
      if (airspaceSimulating.value) startDroneSimulation();
    } else {
      rebuildAirspaceNetwork();
    }

    scene3D.invalidate();
  }

  function exitAirspaceMode() {
    airspaceMode.value = false;
    clearAirspaceSelection();
    stopDroneSimulation();

    if (airspaceOverlay) airspaceOverlay.object3d.visible = false;
    if (droneFleet) droneFleet.object3d.visible = false;

    applyVisibility();
    scene3D?.invalidate();
  }

  function setAirspaceOption(key, value) {
    if (!(key in airspaceOptions) || airspaceOptions[key] === value) return;
    airspaceOptions[key] = value;
    // 事件期间改参会改变整改基线，旧建议作废，由用户决定是否重新评估
    incidentRemedies.value = null;
    rebuildAirspaceNetwork();
  }

  function toggleAirspaceLayer(key) {
    if (!(key in airspaceLayers)) return;
    airspaceLayers[key] = !airspaceLayers[key];

    // 隐藏对应图层时，同步收起正在查看的详情
    const typeByLayer = {
      routes: 'route',
      stations: 'station',
      demand: 'demand',
      noFly: 'noFly',
    };
    if (!airspaceLayers[key] && airspaceSelection.value?.type === typeByLayer[key]) {
      clearAirspaceSelection();
    }

    applyAirspaceLayers();
  }

  function toggleAirspaceSimulation() {
    airspaceSimulating.value = !airspaceSimulating.value;
    if (airspaceSimulating.value) {
      if (airspaceMode.value) startDroneSimulation();
    } else {
      stopDroneSimulation();
    }
  }

  /** 保存当前网络为 A / B；允许跨种子保存，对比时由 scenario 层给强警告 */
  function saveScenario(slot) {
    if (!airspaceNetwork.value) return;
    const snapshot = createScenarioSnapshot(airspaceNetwork.value, {
      label: slot === 'a' ? '方案 A' : '方案 B',
      seed: seed.value,
    });
    if (!snapshot) return;
    if (slot === 'a') scenarioA.value = snapshot;
    else scenarioB.value = snapshot;
  }

  function clearScenario(slot) {
    if (slot === 'a') scenarioA.value = null;
    else scenarioB.value = null;
  }

  function openPlanCard() {
    if (airspaceNetwork.value) planCardOpen.value = true;
  }

  /**
   * 注入事件
   * 事件只改输入约束，重规划仍走同一条管线。
   * 不预先占用方案槽：用户手动存的 A/B 不该被演练悄悄覆盖。
   */
  async function injectIncident(type) {
    if (!cityData || !airspaceNetwork.value || airspacePlanning.value) return;
    if (activeIncident.value) return;

    const before = airspaceNetwork.value;
    const incident =
      type === 'noFly'
        ? createTemporaryNoFlyZone(before, cityData)
        : type === 'altitudeLimit'
          ? createTemporaryAltitudeLimit(before, cityData)
          : createStationFailureIncident(before);
    if (!incident) return;

    incidentBeforeNetwork = before;
    activeIncident.value = incident;
    incidentImpact.value = null;
    incidentRemedies.value = null;

    await rebuildAirspaceNetwork();
    await evaluateRemedies();
  }

  /** 结束演练：回到常态网络，A/B 保留，方便回看 */
  async function clearIncident() {
    if (!activeIncident.value) return;

    resetIncidentState();
    await rebuildAirspaceNetwork();
  }

  /** 评估整改：候选只有相邻高度层与 +1 站，每次评估最多建三张网 */
  async function evaluateRemedies() {
    if (!cityData || !activeIncident.value || !airspaceNetwork.value || remedyEvaluating.value) {
      return;
    }

    remedyEvaluating.value = true;
    incidentRemedies.value = null;
    await nextTick();

    try {
      incidentRemedies.value = suggestRemedies(
        cityData,
        airspaceOptions,
        activeIncident.value,
        airspaceNetwork.value
      );
    } catch (error) {
      console.error('[3D] 整改建议评估失败:', error);
      incidentRemedies.value = [];
    } finally {
      remedyEvaluating.value = false;
    }
  }

  /**
   * 应用整改
   * 整改前后网络只在两个槽都空时自动落盘：A = 事件后、B = 整改后，
   * 对比直接回答"整改有没有用"；任一槽被占用就不碰用户方案。
   */
  async function applyRemedy(remedy) {
    if (!remedy || !activeIncident.value) return;

    const beforeNetwork = airspaceNetwork.value;

    // 缩小空域半径是"协调措施"，事件本身也要跟着改，重算与后续 diff 才一致
    if (remedy.incidentRadius && activeIncident.value.type === 'noFly') {
      activeIncident.value = { ...activeIncident.value, radius: remedy.incidentRadius };
    }

    Object.assign(airspaceOptions, remedy.options);
    incidentRemedies.value = null;
    await rebuildAirspaceNetwork();

    const afterNetwork = airspaceNetwork.value;
    if (beforeNetwork && afterNetwork && !scenarioA.value && !scenarioB.value) {
      scenarioA.value = createScenarioSnapshot(beforeNetwork, {
        label: '事件后',
        seed: seed.value,
      });
      scenarioB.value = createScenarioSnapshot(afterNetwork, {
        label: '整改后',
        seed: seed.value,
      });
      compareOpen.value = true;
    }
  }

  /** 事件坐标与失败站点都属于上一张网络，换城或结束时必须清空 */
  function resetIncidentState() {
    activeIncident.value = null;
    incidentBeforeNetwork = null;
    incidentImpact.value = null;
    incidentRemedies.value = null;
  }

  /**
   * 从分享链接恢复种子与低空参数
   * 只接受白名单里的值：URL 是外部输入，不能拿它当任意配置源。
   * @returns {boolean} 是否需要在首屏生成后自动进入低空模式
   */
  function applyShareQuery() {
    const sharedSeed = Number(route.query.seed);
    if (Number.isInteger(sharedSeed) && sharedSeed > 0) seed.value = sharedSeed;

    const agl = Number(route.query.agl);
    if ([60, 90, 120].includes(agl)) airspaceOptions.layerAGL = agl;

    const stations = Number(route.query.stations);
    if ([2, 3, 4].includes(stations)) airspaceOptions.stationCount = stations;

    const demand = Number(route.query.demand);
    if ([16, 24, 32].includes(demand)) airspaceOptions.demandCount = demand;

    return route.query.mode === 'airspace';
  }

  /** 鼠标位置 → NDC → 低空拾取 */
  function pickAirspaceAt(event) {
    if (!airspaceOverlay || !scene3D || !canvasHost.value) return null;

    const rect = canvasHost.value.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, scene3D.camera);
    return airspaceOverlay.raycast(raycaster);
  }

  function airspaceStatusLabel(status) {
    return { approved: '通过', warning: '告警', rejected: '驳回' }[status] || '—';
  }

  function formatAirspacePick(pick) {
    const item = pick.item;
    if (pick.type === 'route') {
      const duration = Number.isFinite(item.durationSeconds)
        ? `${(item.durationSeconds / 60).toFixed(1)} min`
        : '无法生成';
      return `航路 ${item.id} · ${airspaceStatusLabel(item.status)} · ${Math.round(
        item.length
      )}m · ${duration}`;
    }
    if (pick.type === 'station') {
      return `起降点 ${item.id} · ${item.type === 'roof' ? '屋顶' : '地面'} · 坪面 ${item.padY.toFixed(0)}m`;
    }
    if (pick.type === 'demand') {
      return `需求点 ${item.id} · ${LAND_USE_META[item.landUse]?.name || item.landUse} · ${Math.round(
        item.area
      )}㎡`;
    }
    if (pick.type === 'noFly') {
      return `禁飞区 ${item.name} · 半径 ${item.radius}m`;
    }
    return '';
  }

  /** 悬停优先，其次选中；两者都没有就清空高亮 */
  function refreshAirspaceHighlight() {
    airspaceOverlay?.highlight(airspaceHoveredPick || airspaceSelectedPick);
  }

  function handlePointerMove(event) {
    if (!airspaceMode.value || !airspaceOverlay || !scene3D) return;
    // 拖动镜头期间不做拾取
    if (event.buttons !== 0) return;

    const now = performance.now();
    if (now - lastAirspaceHoverAt < 45) return;
    lastAirspaceHoverAt = now;

    const pick = pickAirspaceAt(event);
    airspaceHoveredPick = pick;
    airspaceHover.value = pick ? formatAirspacePick(pick) : '';
    airspaceHoverPosition.x = event.clientX;
    airspaceHoverPosition.y = event.clientY;

    if (canvasHost.value) canvasHost.value.style.cursor = pick ? 'pointer' : '';
    refreshAirspaceHighlight();
  }

  function handlePointerLeave() {
    airspaceHoveredPick = null;
    airspaceHover.value = '';
    if (canvasHost.value) canvasHost.value.style.cursor = '';
    refreshAirspaceHighlight();
  }

  function clearAirspaceSelection() {
    airspaceSelectedPick = null;
    airspaceHoveredPick = null;
    airspaceSelection.value = null;
    airspaceHover.value = '';
    if (canvasHost.value) canvasHost.value.style.cursor = '';
    airspaceOverlay?.clearHighlight();
  }

  /** 把镜头推到某个航路 / 起降点 / 需求点 / 禁飞区 */
  function frameAirspaceTarget(type, item) {
    if (!scene3D || !item) return;

    let centerX = 0;
    let centerY = 0;
    let centerZ = 0;
    let radius = 200;

    if (type === 'route' && item.path?.length) {
      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      let minZ = Infinity;
      let maxZ = -Infinity;

      for (const point of item.path) {
        minX = Math.min(minX, point.x);
        maxX = Math.max(maxX, point.x);
        minY = Math.min(minY, point.y);
        maxY = Math.max(maxY, point.y);
        minZ = Math.min(minZ, point.z);
        maxZ = Math.max(maxZ, point.z);
      }

      centerX = (minX + maxX) / 2;
      centerY = (minY + maxY) / 2;
      centerZ = (minZ + maxZ) / 2;
      radius = Math.max(140, Math.hypot(maxX - minX, maxZ - minZ) * 0.55);
    } else if (type === 'demand') {
      centerX = item.x;
      centerY = item.groundY + 30;
      centerZ = item.z;
      radius = 160;
    } else if (type === 'station') {
      centerX = item.x;
      centerY = item.padY;
      centerZ = item.z;
      radius = 180;
    } else if (type === 'noFly') {
      centerX = item.x;
      centerY = (item.groundY ?? 0) + 80;
      centerZ = item.z;
      radius = item.radius * 1.8;
    } else {
      return;
    }

    const distance = radius * 1.4;
    scene3D.moveCamera({
      position: [centerX + distance, centerY + distance * 0.65, centerZ + distance],
      target: [centerX, centerY, centerZ],
      duration: 850,
    });
  }

  function frameAirspacePick(pick) {
    if (!pick) return;
    // 被驳回且没有路径的航路，镜头对准它的需求点
    if (pick.type === 'route' && !pick.item.path) {
      const point = airspaceNetwork.value?.demand.find(
        (demand) => demand.id === pick.item.demandId
      );
      if (point) frameAirspaceTarget('demand', point);
      return;
    }
    frameAirspaceTarget(pick.type, pick.item);
  }

  function locateAirspaceSelection() {
    frameAirspacePick(airspaceSelectedPick);
  }

  /** 点击审批问题：选中相关航路并飞过去 */
  function locateAirspaceIssue(issue) {
    const network = airspaceNetwork.value;
    if (!network) return;

    const routeId = issue.routeIds?.[0] || issue.routeId;
    if (!routeId) return;

    const route = network.routes.find((item) => item.id === routeId);
    if (!route) return;

    const pick = route.path
      ? { type: 'route', item: route }
      : {
          type: 'demand',
          item: network.demand.find((demand) => demand.id === route.demandId),
        };
    if (!pick.item) return;

    airspaceSelectedPick = pick;
    airspaceSelection.value = pick;
    refreshAirspaceHighlight();
    frameAirspacePick(pick);
  }

  function handlePointerDown(event) {
    pointerDownX = event.clientX;
    pointerDownY = event.clientY;

    // 开始拖动时收起悬停高亮，避免拖镜头时残留一个亮条
    if (airspaceMode.value) {
      airspaceHoveredPick = null;
      airspaceHover.value = '';
      refreshAirspaceHighlight();
    }
  }

  /**
   * 点击拾取
   * 城市模式打建筑；低空模式打航路 / 起降点 / 需求点 / 禁飞区。
   * 拖动超过 5px 视为旋转镜头，不触发选择。
   */
  function handleCanvasClick(event) {
    if (!scene3D) return;
    if (Math.hypot(event.clientX - pointerDownX, event.clientY - pointerDownY) > 5) return;

    if (airspaceMode.value) {
      const pick = pickAirspaceAt(event);
      airspaceSelectedPick = pick;
      airspaceSelection.value = pick;
      refreshAirspaceHighlight();
      return;
    }

    if (!buildingMesh) return;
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
    // 城市数据要换了，旧的低空网络与机队必须先释放
    disposeAirspace();
    resetIncidentState();
    generating.value = true;
    // 让出一帧，让「生成中」提示先画出来
    await nextTick();

    try {
      disposeCity();
      picked.value = null;

      const city = await generateCity({ seed: seed.value, tileId: 'tile-0' });
      cityData = city;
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
      // 低空模式下换城后要重建网络；城市模式下按需在进入时再算
      if (airspaceMode.value) await rebuildAirspaceNetwork();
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

    // 分享链接在首屏生成前应用，避免先生成默认城市再重新生成一份
    const enterAirspaceAfterGenerate = applyShareQuery();

    await generate();

    // mode=airspace 的链接要等城市就绪后再进低空模式（网络依赖城市数据）
    if (enterAirspaceAfterGenerate && !errorMessage.value) {
      enterAirspaceMode();
    }
  });

  onUnmounted(() => {
    // 先停动画与内容，再释放反射、场景壳与 Worker
    stopBuildingIntro();
    stopWaterAnimation();
    disposeAirspace();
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

  .airspace-tooltip {
    position: fixed;
    z-index: 30;
    max-width: 70vw;
    overflow: hidden;
    padding: 5px 9px;
    border: 1px solid rgba(73, 215, 255, 0.28);
    border-radius: 6px;
    background: rgba(10, 18, 26, 0.92);
    color: #d9f4ff;
    font-size: 11px;
    line-height: 1.4;
    text-overflow: ellipsis;
    white-space: nowrap;
    pointer-events: none;
    transform: translate(14px, 14px);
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
