<template>
  <!-- 本页不套 MenuLayout：三维场景需要铺满整个窗口，左侧菜单会挤压画布 -->
  <div class="city-page">
    <div ref="canvasHost" class="canvas-host"></div>

    <!-- 批次 13 调试面板：正式版会由 ControlPanel / StatsHud 取代 -->
    <div class="hud">
      <div class="hud-title">程序化城市 · 批次 13</div>

      <label class="hud-row">
        <span>种子</span>
        <input v-model.number="seed" type="number" min="1" :disabled="generating" />
      </label>

      <!-- 时段：6 点日出、18 点日落，改时间会同步太阳方位与水面高光 -->
      <label class="hud-row hud-range">
        <span>时段</span>
        <input
          v-model.number="hour"
          type="range"
          min="6"
          max="18"
          step="0.1"
          @input="applyTimeOfDay"
        />
        <b class="hud-hour">{{ hourLabel }}</b>
      </label>

      <label class="hud-toggle">
        <input v-model="waterAnimated" type="checkbox" @change="syncWaterAnimation" />
        <span>水面流动</span>
      </label>

      <div class="hud-actions">
        <button type="button" :disabled="generating" @click="generate">重新生成</button>
        <button type="button" class="ghost" :disabled="generating" @click="randomSeed">
          换种子
        </button>
      </div>

      <div class="hud-stats">
        <div><span>渲染后端</span><b>{{ backend.toUpperCase() }}</b></div>
        <div><span>生成耗时</span><b>{{ stats.elapsedMs.toFixed(0) }} ms</b></div>
        <div><span>地形顶点</span><b>{{ formatNumber(stats.vertexCount) }}</b></div>
        <div><span>路网节点</span><b>{{ formatNumber(stats.nodeCount) }}</b></div>
        <div><span>道路段</span><b>{{ formatNumber(stats.roadCount) }}</b></div>
        <div><span>跨河桥</span><b>{{ formatNumber(stats.bridgeCount) }}</b></div>
        <div><span>交叉口</span><b>{{ formatNumber(stats.junctionCount) }}</b></div>
        <div><span>街区</span><b>{{ formatNumber(stats.blockCount) }}</b></div>
        <div><span>地块</span><b>{{ formatNumber(stats.lotCount) }}</b></div>
        <div><span>建筑</span><b>{{ formatNumber(stats.buildingCount) }}</b></div>
        <div><span>建筑批次</span><b>{{ stats.buildingBatchCount }}</b></div>
        <div><span>地标</span><b>{{ stats.landmarkCount }}</b></div>
        <div><span>屋顶设备</span><b>{{ formatNumber(stats.rooftopPropCount) }}</b></div>
        <div><span>行道树</span><b>{{ formatNumber(stats.streetTreeCount) }}</b></div>
        <div><span>公园树</span><b>{{ formatNumber(stats.parkTreeCount) }}</b></div>
        <div><span>路灯</span><b>{{ formatNumber(stats.streetLightCount) }}</b></div>
        <div><span>桥墩</span><b>{{ formatNumber(stats.pierCount) }}</b></div>
        <div><span>栏杆柱</span><b>{{ formatNumber(stats.railingPostCount) }}</b></div>
        <div><span>最高楼</span><b>{{ stats.buildingMaxHeight.toFixed(0) }} m</b></div>
        <div><span>三角形</span><b>{{ formatNumber(stats.triangles) }}</b></div>
        <div><span>DrawCall</span><b>{{ stats.drawCalls }}</b></div>
      </div>

      <!-- 用地构成：图例与地块面色同源，按面积占比显示 -->
      <div class="hud-landuse">
        <div v-for="item in landUseRows" :key="item.code" class="hud-landuse-item">
          <i :style="{ backgroundColor: item.color }"></i>
          <span>{{ item.name }}</span>
          <b>{{ item.ratio }}%</b>
        </div>
      </div>

      <details class="hud-notes">
        <summary>真实项目做法</summary>
        <p><i>地形</i>{{ notes.terrain }}</p>
        <p><i>水系</i>{{ notes.waterway }}</p>
        <p><i>水位</i>{{ notes.waterLevel }}</p>
        <p><i>用地</i>{{ notes.landUse }}</p>
        <p><i>植被</i>{{ notes.vegetation }}</p>
        <p><i>桥梁</i>{{ notes.bridge }}</p>
      </details>
    </div>

    <div v-if="generating" class="loading-mask">生成中…</div>
    <div v-if="errorMessage" class="error-mask">{{ errorMessage }}</div>

    <!-- 本页不套 MenuLayout，没有侧边栏可以切页，这里补一个返回入口 -->
    <button type="button" class="back-link" @click="goHome">← 返回首页</button>
  </div>
</template>

<script setup name="3D">
  import { ref, computed, onMounted, onUnmounted, nextTick } from 'vue';
  import { Scene3D } from './common/classes/Scene3D.js';
  import { createCityDataSource, DEFAULT_CITY_OPTIONS } from './common/data/dataSource.js';
  import {
    LAND_USE_COLORS,
    LAND_USE_META,
    LAND_USE_ORDER,
  } from './common/generator/landUse.js';
  import { TerrainMesh } from './common/render/TerrainMesh.js';
  import { WaterSurface } from './common/render/WaterSurface.js';
  import { RoadMeshBuilder } from './common/render/RoadMeshBuilder.js';
  import { BlockMeshBuilder } from './common/render/BlockMeshBuilder.js';
  import { BuildingMesh } from './common/render/BuildingMesh.js';
  import { RooftopMesh } from './common/render/RooftopMesh.js';
  import { TreeMesh } from './common/render/TreeMesh.js';
  import { StreetLightMesh } from './common/render/StreetLightMesh.js';
  import { BridgeMesh } from './common/render/BridgeMesh.js';

  const canvasHost = ref(null);
  const seed = ref(DEFAULT_CITY_OPTIONS.seed);
  const generating = ref(false);
  const errorMessage = ref('');
  // 实际使用的渲染后端：webgpu / webgl（WebGPU 不可用时自动回落）
  const backend = ref('webgpu');
  // 一天中的时刻（小时）与水面动画开关
  const hour = ref(15);
  const waterAnimated = ref(true);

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
  let roadMeshBuilder = null;
  let blockMeshBuilder = null;
  let buildingMesh = null;
  let rooftopMesh = null;
  let treeMesh = null;
  let streetLightMesh = null;
  let bridgeMesh = null;

  const formatNumber = (value) => (value ?? 0).toLocaleString('en-US');

  /** 时段标签：15.5 → 15:30 */
  const hourLabel = computed(() => {
    const h = Math.floor(hour.value);
    const m = Math.round((hour.value - h) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  });

  let waterAnimationHandle = null;
  let waterElapsed = 0;
  let lastWaterFrame = 0;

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

  /** 把时段同步给场景光照与水面高光方向 */
  function applyTimeOfDay() {
    if (!scene3D) return;
    const direction = scene3D.setTimeOfDay(hour.value);
    waterSurface?.setSunDirection(direction.x, direction.y, direction.z);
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

    generating.value = true;
    // 让出一帧，让「生成中」提示先画出来
    await nextTick();

    try {
      disposeCity();

      const dataSource = createCityDataSource({ seed: seed.value });
      const city = dataSource.generateTile({ tileId: 'tile-0' });

      terrainMesh = new TerrainMesh();
      scene3D.scene.add(terrainMesh.build(city));

      waterSurface = new WaterSurface();
      scene3D.scene.add(waterSurface.build(city));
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

    try {
      // 渲染器初始化是异步的（要等 GPU 适配器就绪），必须 await
      scene3D = new Scene3D(canvasHost.value);
      await scene3D.init();
      backend.value = scene3D.backend;
    } catch (error) {
      console.error('[3D] 渲染器初始化失败:', error);
      errorMessage.value = '当前环境不支持 WebGPU 或 WebGL2，无法渲染三维场景';
      scene3D = null;
      return;
    }

    await generate();
  });

  onUnmounted(() => {
    // 先停动画与内容，再释放场景壳
    stopWaterAnimation();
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

  .hud {
    position: absolute;
    top: 16px;
    left: 16px;
    width: 232px;
    padding: 14px 16px;
    border-radius: 10px;
    background: rgba(14, 22, 30, 0.82);
    backdrop-filter: blur(8px);
    color: #e6edf3;
    font-size: 12px;
    line-height: 1.6;
    user-select: none;
  }

  .hud-title {
    margin-bottom: 10px;
    font-size: 13px;
    font-weight: 600;
    letter-spacing: 0.4px;
    color: #fff;
  }

  .hud-row {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 10px;

    span {
      flex: 0 0 32px;
      color: #9fb0bf;
    }

    input {
      flex: 1;
      min-width: 0;
      padding: 4px 8px;
      border: 1px solid rgba(255, 255, 255, 0.18);
      border-radius: 6px;
      background: rgba(255, 255, 255, 0.06);
      color: #e6edf3;
      font-size: 12px;
      outline: none;

      &:focus {
        border-color: #4a9eda;
      }
    }
  }

  .hud-range {
    input[type='range'] {
      flex: 1;
      min-width: 0;
      height: 4px;
      padding: 0;
      border: none;
      border-radius: 2px;
      background: rgba(255, 255, 255, 0.18);
      accent-color: #4a9eda;
      cursor: pointer;
    }

    .hud-hour {
      flex: 0 0 38px;
      color: #fff;
      font-size: 12px;
      font-weight: 500;
      text-align: right;
      font-variant-numeric: tabular-nums;
    }
  }

  .hud-toggle {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-bottom: 10px;
    color: #9fb0bf;
    font-size: 12px;
    cursor: pointer;

    input {
      margin: 0;
      accent-color: #4a9eda;
      cursor: pointer;
    }
  }

  .hud-actions {
    display: flex;
    gap: 8px;
    margin-bottom: 12px;

    button {
      flex: 1;
      padding: 6px 0;
      border: none;
      border-radius: 6px;
      background: #2f81c7;
      color: #fff;
      font-size: 12px;
      cursor: pointer;
      transition: background-color 0.2s;

      &:hover:not(:disabled) {
        background: #3f95dd;
      }

      &:disabled {
        opacity: 0.5;
        cursor: not-allowed;
      }

      &.ghost {
        background: rgba(255, 255, 255, 0.12);

        &:hover:not(:disabled) {
          background: rgba(255, 255, 255, 0.2);
        }
      }
    }
  }

  .hud-stats {
    padding-top: 10px;
    border-top: 1px solid rgba(255, 255, 255, 0.12);

    div {
      display: flex;
      justify-content: space-between;
      color: #9fb0bf;

      b {
        color: #fff;
        font-weight: 500;
      }
    }
  }

  .hud-landuse {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 4px 10px;
    margin-top: 10px;
    padding-top: 8px;
    border-top: 1px solid rgba(255, 255, 255, 0.12);
    color: #9fb0bf;
    font-size: 11px;
  }

  .hud-landuse-item {
    display: flex;
    align-items: center;
    gap: 5px;

    i {
      flex: 0 0 8px;
      width: 8px;
      height: 8px;
      border-radius: 2px;
    }

    b {
      margin-left: auto;
      color: #fff;
      font-weight: 500;
    }
  }

  .hud-notes {
    margin-top: 10px;
    padding-top: 8px;
    border-top: 1px solid rgba(255, 255, 255, 0.12);
    color: #9fb0bf;

    summary {
      cursor: pointer;
      color: #7fb6e0;
      outline: none;
    }

    p {
      margin: 8px 0 0;
      font-size: 11px;
      line-height: 1.7;

      i {
        display: inline-block;
        margin-right: 6px;
        padding: 0 5px;
        border-radius: 3px;
        background: rgba(255, 255, 255, 0.1);
        color: #cfdae4;
        font-style: normal;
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
    // 与左侧调试面板同一视觉语言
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
