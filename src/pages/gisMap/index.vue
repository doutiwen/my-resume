<template>
  <div class="gis-demo">
    <!-- 用 visibility 隐藏而不是 display:none，保证返回地图时 OpenLayers 尺寸不失效 -->
    <div :class="['gis-demo__view', { 'is-hidden': viewMode !== 'map' }]">
      <div ref="mapRef" class="gis-demo__map"></div>

    <!-- 左侧工作区：业务说明、坐标工具、绘制工具与图例，统一纵向排列避免固定坐标互相压盖 -->
    <div class="gis-demo__rail">
      <section class="panel intro">
        <p class="intro-kicker">WEBGIS · 用地合规一张图</p>
        <h1 class="intro-title">用地选址合规预检</h1>
        <p class="intro-sub">自然资源用途管制辅助核查 · 全国尺度演示数据</p>

      <dl class="stats">
        <div>
          <dt>拟用地范围</dt>
          <dd>{{ parcelNameText }}</dd>
        </div>
        <div>
          <dt>拟用地面积</dt>
          <dd>{{ parcelAreaText }}</dd>
        </div>
        <div>
          <dt>占用耕地</dt>
          <dd>{{ preflightValue('耕地') }}</dd>
        </div>
        <div>
          <dt>占永久基本农田</dt>
          <dd>{{ preflightValue('永久基本农田') }}</dd>
        </div>
        <div>
          <dt>占生态保护红线</dt>
          <dd>{{ preflightValue('生态保护红线') }}</dd>
        </div>
        <div>
          <dt>预检结论</dt>
          <dd>{{ conclusionText }}</dd>
        </div>
        <div>
          <dt>参考行政区</dt>
          <dd>{{ adminText }}</dd>
        </div>
        <div>
          <dt>当前坐标</dt>
          <dd>{{ coordText }}</dd>
        </div>
      </dl>

      <div class="intro-actions">
        <button
          type="button"
          class="demo-parcel-btn"
          title="示例方案 A：占压耕地与永久基本农田"
          :disabled="guideRunning"
          @click="useDemoParcel('A')"
        >
          示例 A
        </button>
        <button
          type="button"
          class="demo-parcel-btn"
          title="示例方案 B：位于城镇开发边界内，未占压重点管控要素"
          :disabled="guideRunning"
          @click="useDemoParcel('B')"
        >
          示例 B
        </button>
          <button type="button" class="guide-btn" :disabled="guideRunning" @click="startGuide">
            {{ guideRunning ? '演示中…' : '一键体验' }}
          </button>
          <button
            type="button"
            class="analysis-launch-btn"
            :disabled="guideRunning"
            @click="openAnalysis"
          >
            合规预检
          </button>
        </div>
      </section>

      <div class="gis-demo__coord-tools">
        <CoordinateLocate class="gis-demo__locate" :kernel="kernel" />
        <CoordinatePickUp
          class="gis-demo__pickup"
          :kernel="kernel"
          @state-change="onPickUpStateChange"
        />
      </div>

      <ToolTik
        class="gis-demo__toolkit"
        :kernel="kernel"
        @draw-complete="onSketchComplete"
        @clear="onSketchClear"
      >
        <Measure :kernel="kernel" type="distance" />
        <Measure :kernel="kernel" type="area" />
      </ToolTik>

      <!-- 图例固定在左侧栏底部，与地图专题图层共用同一套业务配色 -->
      <Legend class="gis-demo__legend" :groups="legendGroups" :default-open="false" />
    </div>

    <!-- 右上：视图与图层控制（支持收起，窄屏默认折叠；同时提供作品说明入口） -->
    <section class="panel control" :class="{ 'is-collapsed': !controlOpen }">
      <header class="control-head">
        <h2 class="control-title">视图与图层</h2>
        <div class="control-head-actions">
          <button type="button" class="control-link" @click="openTechNotes">说明</button>
          <button
            type="button"
            class="control-toggle"
            :aria-expanded="controlOpen"
            :aria-label="controlOpen ? '收起视图与图层' : '展开视图与图层'"
            @click="controlOpen = !controlOpen"
          >
            {{ controlOpen ? '收起' : '展开' }}
          </button>
        </div>
      </header>

      <div v-show="controlOpen" class="control-body">
      <div class="row">
        <span class="row-label">视图投影</span>
        <div class="segment">
          <button
            type="button"
            title="CGCS2000 地理坐标（默认）"
            :class="{ active: projection === ProjectionCode.EPSG_4490 }"
            @click="switchProjection(ProjectionCode.EPSG_4490)"
          >
            4490
          </button>
          <button
            type="button"
            title="WGS 84 地理坐标"
            :class="{ active: projection === ProjectionCode.EPSG_4326 }"
            @click="switchProjection(ProjectionCode.EPSG_4326)"
          >
            4326
          </button>
          <button
            type="button"
            title="Web Mercator 投影"
            :class="{ active: projection === ProjectionCode.EPSG_3857 }"
            @click="switchProjection(ProjectionCode.EPSG_3857)"
          >
            3857
          </button>
        </div>
      </div>

      <div class="row">
        <span class="row-label">底图</span>
        <BasemapControl
          :kernel="kernel"
          :data="basemaps"
          :active-id="basemapId"
          inline
          @change="onBasemapChange"
        />
      </div>

      <div class="layer-block">
        <span class="row-label">专题图层</span>
        <div class="layer-list">
          <label v-for="layer in CHECK_LAYERS" :key="layer.key" class="layer-check">
            <input
              type="checkbox"
              :checked="layerVisibility[layer.key]"
              :disabled="swipeOn && layer.key !== 'landuse'"
              @change="toggleLayer(layer.key)"
            />
            <span>{{ layer.name }}</span>
          </label>
        </div>
      </div>

      <div class="row">
        <span class="row-label">卷帘对比</span>
        <button type="button" class="wide" @click="toggleSwipe">
          {{ swipeOn ? '已开启' : '未开启' }}
        </button>
      </div>

      <div class="row">
        <span class="row-label">专题透明度</span>
        <input
          class="slider"
          type="range"
          min="0.3"
          max="1"
          step="0.05"
          :value="opacity"
          aria-label="图层透明度"
          @input="onOpacityChange"
        />
      </div>
      </div>
    </section>

    <!-- 卷帘对比：左侧现状地类 vs 右侧规划管控合成层 -->
    <MapSwipe
      v-if="swipeOn && kernel"
      :kernel="kernel"
      :left-layer-id="RESOURCE_LAYER_IDS.LAND_USE"
      :right-layer-id="RESOURCE_LAYER_IDS.PLANNING"
    />

    <!-- 标注与出图：两个自带触发的浮层工具 -->
    <MapSign :kernel="kernel" placement="bottom-left" storage-key="gisMap:markers" />
    <MapPrint
      :kernel="kernel"
      placement="bottom-right"
      :legend-groups="legendGroups"
      :default-title="printTitle"
      :project-name="selected?.name ?? ''"
      :crs-text="crsLabel"
      footer-text="用地选址合规预检 · 全国尺度演示数据"
    />

    <!-- 右下：缩放 -->
    <Zoom class="gis-demo__zoom" :kernel="kernel" :extent="dataExtent" />

    <!-- 在线底图的版权署名 -->
    <p v-if="attributionText" class="gis-demo__attribution">{{ attributionText }}</p>
    </div>

    <!-- 合规预检：双视图共用面板，地球模式下也能直接预检并同步 3D 结果 -->
    <Analysis
      ref="analysisRef"
      :kernel="kernel"
      :parcel="selected"
      :layers="CHECK_LAYERS"
      :checked-keys="preflightChecked"
      :target-features="preflightTargetFeatures"
      :checked-categories="preflightCheckedCategories"
      :schemes="schemes"
      :show-trigger="false"
      @checked-change="onPreflightCheckedChange"
      @complete="onPreflightComplete"
      @clear="onPreflightClear"
      @save-scheme="onSaveScheme"
      @clear-schemes="onClearSchemes"
      @avoidance="onAvoidanceSuggestion"
      @score-change="onPreflightScore"
    />

    <!-- 地球模式：Cesium 懒加载，切走即销毁；共享专题图层、预检结果、避让与比选状态 -->
    <GlobeView
      v-if="viewMode === 'globe'"
      :features="provinces"
      :resource-data="resourceData"
      :layer-visibility="layerVisibility"
      :selected-id="adminProvince?.id ?? null"
      :analysis-overlay="globeOverlay"
      :suggestion="globeSuggestion"
      :comparison="globeComparison"
      :parcel="selected"
      :basemap-id="basemapId"
      :opacity="opacity"
      @select="onGlobeSelect"
      @select-parcel="onGlobeSelectParcel"
      @toggle-layer="onGlobeToggleLayer"
      @opacity-change="onGlobeOpacityChange"
      @basemap-change="onGlobeBasemapChange"
      @use-demo="useDemoParcel"
      @run-guide="startGuide"
      @open-analysis="openAnalysis"
    />

    <!-- 窄屏隐藏右侧技术档案浮条：地球模式下由该入口打开作品说明 -->
    <button
      v-if="viewMode === 'globe'"
      type="button"
      class="gis-demo__notes-btn"
      @click="openTechNotes"
    >
      作品说明
    </button>

    <div class="gis-demo__mode" role="group" aria-label="视图模式">
      <button
        v-for="item in VIEW_MODES"
        :key="item.id"
        type="button"
        :class="{ active: viewMode === item.id }"
        @click="selectViewMode(item.id)"
      >
        {{ item.label }}
      </button>
    </div>

    <div v-if="guide.active" class="gis-demo__guide" role="status">
      <span class="guide-step">{{ guide.step }}/{{ guide.total }}</span>
      <span class="guide-text">{{ guide.text }}</span>
      <button type="button" class="guide-close" @click="stopGuide">
        {{ guideRunning ? '结束' : '关闭' }}
      </button>
    </div>

    <div v-if="viewPrompt" class="gis-demo__prompt" role="alert">
      <span class="prompt-text">{{ viewPrompt.text }}</span>
      <template v-if="viewPrompt.type === 'confirm'">
        <button type="button" class="prompt-btn primary" @click="confirmGlobe">仍然进入</button>
        <button type="button" class="prompt-btn" @click="viewPrompt = null">留在二维</button>
      </template>
      <button v-else type="button" class="prompt-btn" @click="viewPrompt = null">知道了</button>
    </div>
  </div>
</template>

<script setup>
  import {
    computed,
    defineAsyncComponent,
    nextTick,
    onBeforeUnmount,
    onMounted,
    reactive,
    ref,
    shallowRef,
  } from 'vue';
  import 'ol/ol.css';
  import {
    KernelEvent,
    LayerGroupType,
    LayerKind,
    ProjectionCode,
    createKernel,
  } from './common/kernel/index.js';
  import Legend from './common/widgets/Legend/index.vue';
  import Zoom from './common/widgets/Zoom/index.vue';
  import BasemapControl from './common/widgets/BasemapControl/index.vue';
  import CoordinateLocate from './common/widgets/CoordinateLocate/index.vue';
  import CoordinatePickUp from './common/widgets/CoordinatePickUp/index.vue';
  import ToolTik from './common/ToolTik/index.vue';
  import MapSwipe from './common/ToolTik/MapSwipe/index.vue';
  import MapSign from './common/ToolTik/MapSign/index.vue';
  import MapPrint from './common/ToolTik/MapPrint/index.vue';
  import Analysis from './common/ToolTik/Analysis/index.vue';
  import Measure from './common/ToolTik/Measure/index.vue';
  import { createDemoBasemaps } from './common/demo/basemapData.js';
  import {
    createAdminBoundaryStyle,
    createControlStyle,
    createLandUseStyle,
    createParcelStyle,
  } from './common/demo/layerStyle.js';
  import { computeExtent, loadProvinceFeatures } from './common/demo/useGeoJson.js';
  import {
    CHECK_LAYERS,
    RESOURCE_LAYER_IDS,
    buildResourceLegendGroups,
    collectCheckFeatures,
    getCheckedCategories,
    getDefaultCheckedKeys,
    loadResourceLayers,
  } from './common/demo/resourceLayers.js';
  import { compareSchemes } from './common/domain/compare.js';
  import { formatAreaHa } from './common/domain/format.js';
  import { evaluateSchemeScore } from './common/domain/scoring.js';
  import { buildSensitivityAnalysis } from './common/domain/scenarios.js';
  import { bboxOf } from './common/analysis/geo/normalize.js';
  import { geodesicArea } from './common/analysis/geo/geodesic.js';
  import { closeActivePanel } from './common/panelRegistry.js';
  import { isLowEndDevice, supportsWebGL2 } from './common/globe/deviceCapability.js';

  // 地球只在切换时加载，避免首屏引入 Cesium
  const GlobeView = defineAsyncComponent(() => import('./common/globe/index.vue'));

  /** 视图模式：二维地图 / Cesium 地球（全景演示已移出主视图切换） */
  const VIEW_MODES = [
    { id: 'map', label: '地图' },
    { id: 'globe', label: '地球' },
  ];

  defineOptions({ name: 'gis-map-demo' });

  /** 行政区参考底图图层 id */
  const ADMIN_LAYER_ID = 'provinces';
  /** 卷帘右侧规划管控合成层包含的图层键 */
  const CONTROL_KEYS = ['farmland', 'ecoRedline', 'urbanBoundary'];
  /** 工具产生的交互图层前缀：点在这些要素上时不清空当前选择 */
  const INTERACTIVE_LAYER_PREFIXES = ['tooltik:', 'measure:', 'sign:', 'analysis:'];

  const basemaps = createDemoBasemaps();
  // 默认使用卫星影像底图（视图同步为 3857）
  const basemapId = ref('satellite');
  const viewMode = ref('map');
  /** 切换视图前的提示：不支持 WebGL2 的提醒，或低端设备进入地球前的确认 */
  const viewPrompt = ref(null);
  let promptTimer = 0;

  function showViewNotice(text) {
    viewPrompt.value = { type: 'notice', text };
    if (promptTimer) clearTimeout(promptTimer);
    promptTimer = setTimeout(() => {
      promptTimer = 0;
      if (viewPrompt.value?.type === 'notice') viewPrompt.value = null;
    }, 3600);
  }

  /** 切换视图模式：低端设备经确认后才加载 Cesium，不支持 WebGL2 直接留在二维 */
  function selectViewMode(id) {
    if (id === viewMode.value) return;
    if (id === 'globe') {
      if (!supportsWebGL2()) {
        showViewNotice('当前浏览器不支持 WebGL2，无法加载 3D 地球');
        return;
      }
      if (isLowEndDevice()) {
        viewPrompt.value = {
          type: 'confirm',
          text: '检测到设备性能较低，加载 3D 地球可能较卡顿，是否继续？',
        };
        return;
      }
    }
    if (promptTimer) {
      clearTimeout(promptTimer);
      promptTimer = 0;
    }
    viewPrompt.value = null;
    viewMode.value = id;
  }

  function confirmGlobe() {
    if (promptTimer) {
      clearTimeout(promptTimer);
      promptTimer = 0;
    }
    viewPrompt.value = null;
    viewMode.value = 'globe';
  }

  const mapRef = ref(null);
  const kernel = shallowRef(null);
  /** 34 个省级面：作为行政区参考底图 */
  const provinces = shallowRef([]);
  /** 全国尺度资源专题数据（现状地类、三区三线、示例地块） */
  const resourceData = shallowRef(null);
  const dataExtent = shallowRef(null);

  // 默认采用 CGCS2000（EPSG:4490），符合自然资源业务坐标系习惯
  const projection = ref(ProjectionCode.EPSG_4490);
  const swipeOn = ref(false);
  /** 视图与图层控制卡展开状态；窄屏启动时默认收起，把地图操作空间留给用户 */
  const controlOpen = ref(true);
  // 卫星影像底图下默认降低专题填充不透明度，让影像透出来
  const opacity = ref(0.72);
  /** 专题图层显隐，与右侧面板勾选联动 */
  const layerVisibility = reactive(
    Object.fromEntries(CHECK_LAYERS.map((layer) => [layer.key, layer.defaultChecked]))
  );

  const coordText = ref('—');
  /** 坐标读数用 rAF 合帧，避免每次 pointermove 都触发面板重渲染 */
  let coordFrame = 0;
  let pendingCoord = null;

  function scheduleCoord(lonLat) {
    pendingCoord = lonLat;
    if (coordFrame) return;
    coordFrame = requestAnimationFrame(() => {
      coordFrame = 0;
      const value = pendingCoord;
      coordText.value = value ? `${value[0].toFixed(4)}°E, ${value[1].toFixed(4)}°N` : '—';
    });
  }

  function cancelCoordFrame() {
    if (coordFrame) {
      cancelAnimationFrame(coordFrame);
      coordFrame = 0;
    }
    pendingCoord = null;
  }
  /** 坐标拾取模式：激活时点击地图只取坐标，不切换选中要素 */
  const pickUpActive = ref(false);
  function onPickUpStateChange(active) {
    pickUpActive.value = active;
  }
  // 拟用地范围要跨线程送进 Worker，用 shallowRef 避免被包成 Proxy
  const selected = shallowRef(null);
  /** 点击省份得到的参考行政区信息，不参与预检 */
  const adminProvince = ref(null);
  /** 完整预检结果：统计卡、地球 3D、导出与方案比选共用 */
  const preflightResult = shallowRef(null);
  const complianceResult = computed(() => preflightResult.value?.conclusion ?? null);
  /** 双方案比选保存的两个方案摘要 */
  const schemes = ref({ A: null, B: null });
  /** 当前预检综合得分（含权重模板），由预检面板同步，供地球视图复用 */
  const preflightScore = shallowRef(null);
  /** 智能避让建议结果（含剩余范围几何），供地球视图展示建议边界与摘要 */
  const avoidanceSuggestion = shallowRef(null);
  /** 预检面板实例，供一键体验流程调用 */
  const analysisRef = ref(null);
  /** 一键体验引导状态 */
  const guide = reactive({ active: false, step: 0, total: 5, text: '' });
  const guideRunning = ref(false);
  let guideToken = 0;
  /** 预检勾选的核查图层，默认全选 */
  const preflightChecked = ref(getDefaultCheckedKeys());
  /** 勾选图层汇总后的叠加目标要素 */
  const preflightTargetFeatures = computed(() =>
    resourceData.value ? collectCheckFeatures(resourceData.value, preflightChecked.value) : []
  );
  /** 已核查的业务类别，供合规规则判断是否核查了城镇开发边界 */
  const preflightCheckedCategories = computed(() =>
    getCheckedCategories(preflightChecked.value)
  );

  const legendGroups = computed(() =>
    resourceData.value ? buildResourceLegendGroups(resourceData.value) : []
  );

  const parcelNameText = computed(() => selected.value?.name ?? '点击示例地块或绘制范围');
  const parcelAreaText = computed(() =>
    selected.value ? formatAreaHa(selected.value.area) : '—'
  );
  const adminText = computed(() => adminProvince.value?.name ?? '点击省份查看');
  /** 地球视图消费的预检结果：占压图斑、外扩范围、结论、综合得分与关键因素 */
  const globeOverlay = computed(() => {
    const result = preflightResult.value;
    if (!result) return null;
    const sensitivity = buildSensitivityAnalysis(result, {
      checkedCategories: preflightCheckedCategories.value,
      templateId: preflightScore.value?.templateId ?? 'balanced',
    });
    return {
      features: result.overlayFeatures ?? [],
      bufferFeatures: result.bufferFeatures ?? [],
      conclusion: result.conclusion ?? null,
      score: preflightScore.value,
      keyFactor: sensitivity.criticalFactor?.key ?? null,
    };
  });
  /** 避让建议方案的 3D 摘要：把当前得分模板下的评分补进建议结果 */
  const globeSuggestion = computed(() => {
    const suggestion = avoidanceSuggestion.value;
    if (!suggestion) return null;
    return {
      ...suggestion,
      score: evaluateSchemeScore(suggestion, {
        templateId: preflightScore.value?.templateId ?? 'balanced',
      }),
    };
  });
  /** 双方案比选摘要：地球面板与 2D 共用同一比选口径 */
  const globeComparison = computed(() => {
    const { A, B } = schemes.value;
    if (!A || !B) return null;
    return compareSchemes(A, B, {
      templateId: preflightScore.value?.templateId ?? 'balanced',
    });
  });
  /** 当前视图坐标系说明，用于出图图签 */
  const crsLabel = computed(() => {
    if (projection.value === ProjectionCode.EPSG_4490) return 'CGCS2000（EPSG:4490）';
    if (projection.value === ProjectionCode.EPSG_4326) return 'WGS 84（EPSG:4326）';
    return 'Web Mercator（EPSG:3857）';
  });
  /** 出图默认图名：随当前拟用地范围变化 */
  const printTitle = computed(() => {
    const name = selected.value?.name;
    if (!name) return '用地选址合规预检图';
    const shortName = name.replace(/\s*拟用地范围$/, '').trim();
    return `${shortName} 合规预检图`;
  });
  const conclusionText = computed(() => {
    if (!selected.value) return '—';
    return complianceResult.value ? complianceResult.value.title : '待预检';
  });

  /** 统计卡上的占压结果：未接入预检前显示“待预检” */
  function preflightValue(key) {
    if (!selected.value) return '—';
    if (!complianceResult.value) return '待预检';
    const item = complianceResult.value.items?.find((entry) => entry.key === key);
    return item ? item.areaText : '未占压';
  }

  function resetPreflight() {
    preflightResult.value = null;
  }

  function onPreflightCheckedChange(next) {
    preflightChecked.value = next;
  }

  function onPreflightComplete(payload) {
    preflightResult.value = payload ?? null;
    avoidanceSuggestion.value = null;
  }

  function onPreflightClear() {
    preflightResult.value = null;
    preflightScore.value = null;
    avoidanceSuggestion.value = null;
  }

  function onPreflightScore(score) {
    preflightScore.value = score ?? null;
  }

  function buildSchemeSnapshot(slot, result) {
    return {
      slot,
      parcelId: result.parcelId ?? selected.value?.id ?? '',
      parcelName: result.parcelName ?? selected.value?.name ?? '',
      area: result.area,
      areaText: result.areaText,
      areaLabel: result.areaLabel,
      conclusion: result.conclusion,
      rows: result.rows,
      geometry: result.parcelGeometry ?? null,
    };
  }

  /** 保存当前预检结果为比选方案 A / B */
  function onSaveScheme(slot) {
    const result = preflightResult.value;
    if (!result || (slot !== 'A' && slot !== 'B')) return;
    schemes.value = {
      ...schemes.value,
      [slot]: buildSchemeSnapshot(slot, result),
    };
  }

  /** 智能避让建议：自动将原方案存为 A、避让建议方案存为 B 进入比选 */
  function onAvoidanceSuggestion(suggestion) {
    const original = preflightResult.value;
    if (!original || !suggestion) return;
    avoidanceSuggestion.value = suggestion;
    schemes.value = {
      A: buildSchemeSnapshot('A', original),
      B: buildSchemeSnapshot('B', suggestion),
    };
  }

  function onClearSchemes() {
    schemes.value = { A: null, B: null };
    avoidanceSuggestion.value = null;
  }

  /** 在线底图的版权署名 */
  const attributionText = computed(() => {
    if (basemapId.value === 'satellite') return '影像 © Esri, Maxar, Earthstar Geographics';
    if (basemapId.value === 'terrain') return '地形 © Esri, HERE, Garmin, USGS';
    if (basemapId.value === 'street') return '街道 © Esri, HERE, Garmin';
    return '';
  });
  /** 行政区 id → 参考信息（二维点击与地球选中共用） */
  function selectAdminProvinceById(id) {
    const province = provinces.value.find((item) => item.id === id);
    if (!province) return;
    adminProvince.value = {
      id: province.id,
      name: province.properties.name,
      area: province.properties.area,
    };
  }

  function onGlobeSelect(payload) {
    if (payload?.id) selectAdminProvinceById(payload.id);
  }

  /** 地球点击示例地块：与二维点击示例地块保持同一选择语义 */
  function onGlobeSelectParcel(payload) {
    const parcel = findDemoParcelById(payload?.id);
    if (parcel) selectDemoParcel(parcel);
  }

  /** 地球面板图层勾选：与二维右侧图层控制共用同一状态 */
  function onGlobeToggleLayer({ key, checked }) {
    if (!(key in layerVisibility)) return;
    layerVisibility[key] = Boolean(checked);
    applyLayerVisibility(kernel.value);
  }

  /** 地球面板底图切换：同步给二维底图控件与署名 */
  function onGlobeBasemapChange(id) {
    if (typeof id === 'string' && id) basemapId.value = id;
  }

  let selectedFeature = null;
  let sketchSeq = 0;

  /** 清除当前高亮的拟用地范围要素 */
  function clearSelectedFeature() {
    if (!selectedFeature) return;
    selectedFeature.set('selected', false);
    selectedFeature.changed();
    selectedFeature = null;
  }

  function findParcelFeature(instance, id) {
    const source = instance?.getLayer?.(RESOURCE_LAYER_IDS.PARCEL)?.getSource?.();
    return (
      source
        ?.getFeatures?.()
        .find((item) => item.getId() === id || item.get('id') === id) ?? null
    );
  }

  /** 按方案槽位取示例地块：A 为占压型方案，B 为合规型方案 */
  function getDemoParcel(slot = 'A') {
    const data = resourceData.value;
    return slot === 'B' ? data?.parcelB : data?.parcel;
  }

  function findDemoParcelById(id) {
    return (resourceData.value?.parcels ?? []).find((parcel) => parcel.id === id) ?? null;
  }

  /** 选中示例地块（点击地图或示例按钮共用） */
  function selectDemoParcel(parcel, feature = null) {
    if (!parcel) return;
    const sameParcel = selected.value?.id === parcel.id && selected.value?.source === 'demo';

    clearSelectedFeature();
    const target = feature ?? findParcelFeature(kernel.value, parcel.id);
    if (target) {
      target.set('selected', true);
      target.changed();
      selectedFeature = target;
    }
    selected.value = {
      id: parcel.id,
      name: parcel.properties.name,
      area: parcel.properties.area,
      geometry: parcel.geometry,
      kind: 'parcel',
      source: 'demo',
    };
    // 重复选中同一地块（如再次定位）不丢弃已有预检结果
    if (!sameParcel) resetPreflight();
  }

  /** 定位并选中示例地块：放大到地块周边，避免全国视角下难以点中 */
  function useDemoParcel(slot = 'A') {
    const parcel = getDemoParcel(slot);
    if (!parcel) return;
    selectDemoParcel(parcel);
    focusParcel(parcel);
  }

  function focusParcel(parcel) {
    const box = bboxOf(parcel.geometry);
    const padX = Math.max((box[2] - box[0]) * 1.8, 0.3);
    const padY = Math.max((box[3] - box[1]) * 1.8, 0.3);
    kernel.value?.fitLonLatExtent([box[0] - padX, box[1] - padY, box[2] + padX, box[3] + padY]);
  }

  /** 绘制完成：绘制出的面作为拟用地范围 */
  function onSketchComplete(payload) {
    const geometry = payload?.geometry;
    // 圆与矩形已由内核采样成 Polygon，点、线不参与预检
    if (geometry?.type !== 'Polygon') return;

    clearSelectedFeature();
    sketchSeq += 1;
    selected.value = {
      id: `sketch-${sketchSeq}`,
      name: `绘制地块 ${sketchSeq}`,
      area: geodesicArea(geometry),
      geometry,
      kind: 'parcel',
      source: 'sketch',
    };
    resetPreflight();
  }

  /** 清除草图时，仅当当前选中的是绘制地块才取消 */
  function onSketchClear() {
    if (selected.value?.source === 'sketch') {
      selected.value = null;
      resetPreflight();
    }
  }

  function wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function setGuideStep(step, text) {
    guide.step = step;
    guide.text = text;
  }

  function stopGuide() {
    guideToken += 1;
    // 结束引导时取消尚未完成的预检，避免后台继续计算
    analysisRef.value?.cancelRun?.();
    guideRunning.value = false;
    guide.active = false;
    guide.step = 0;
    guide.text = '';
  }

  /** 一键体验：示例 A 预检并保存 → 切换示例 B 预检并保存 → 展示双方案比选 */
  async function startGuide() {
    if (guideRunning.value) return;
    const token = ++guideToken;
    guideRunning.value = true;
    guide.active = true;
    onClearSchemes();
    try {
      setGuideStep(1, '定位示例方案 A：占压耕地与永久基本农田');
      useDemoParcel('A');
      await wait(450);
      if (token !== guideToken) return;

      setGuideStep(2, '打开合规预检面板');
      await nextTick();
      analysisRef.value?.openPanel?.();
      await wait(300);
      if (token !== guideToken) return;

      setGuideStep(3, '对方案 A 执行预检并保存为方案 A');
      await nextTick();
      const resultA = await analysisRef.value?.runPreflight?.();
      if (token !== guideToken) return;
      if (!resultA) {
        setGuideStep(3, '方案 A 预检未完成，请查看面板提示后重试');
        return;
      }
      onSaveScheme('A');
      await wait(350);
      if (token !== guideToken) return;

      setGuideStep(4, '切换示例方案 B（城镇开发边界内），再次预检并保存');
      useDemoParcel('B');
      await wait(450);
      if (token !== guideToken) return;
      await nextTick();
      const resultB = await analysisRef.value?.runPreflight?.();
      if (token !== guideToken) return;
      if (!resultB) {
        setGuideStep(4, '方案 B 预检未完成，请查看面板提示后重试');
        return;
      }
      onSaveScheme('B');
      await wait(300);
      if (token !== guideToken) return;

      setGuideStep(5, '比选完成：查看方案对比，可导出结果或生成核查图');
    } finally {
      if (token === guideToken) guideRunning.value = false;
    }
  }

  /** 合并多组经纬度范围，初始视角同时覆盖行政区与专题数据 */
  function mergeExtents(...extents) {
    const valid = extents.filter(Boolean);
    if (!valid.length) return null;
    return valid.reduce((acc, extent) => [
      Math.min(acc[0], extent[0]),
      Math.min(acc[1], extent[1]),
      Math.max(acc[2], extent[2]),
      Math.max(acc[3], extent[3]),
    ]);
  }

  /** 应用专题图层显隐：卷帘开启时单独管控层隐藏，由规划合成层承担右侧对比 */
  function applyLayerVisibility(instance) {
    if (!instance) return;
    for (const layer of CHECK_LAYERS) {
      const visible =
        layer.key === 'landuse'
          ? layerVisibility[layer.key]
          : !swipeOn.value && layerVisibility[layer.key];
      instance.setLayerVisible(layer.layerId, visible);
    }
  }

  function toggleLayer(key) {
    layerVisibility[key] = !layerVisibility[key];
    applyLayerVisibility(kernel.value);
  }

  /** 卷帘右侧的规划管控合成层：基本农田 + 生态红线 + 城镇开发边界 */
  function addPlanningLayer(instance) {
    const data = resourceData.value;
    if (!data) return;
    instance.addLayer({
      id: RESOURCE_LAYER_IDS.PLANNING,
      kind: LayerKind.VECTOR,
      groupType: LayerGroupType.DEFAULT,
      zIndex: 125,
      features: collectCheckFeatures(data, CONTROL_KEYS),
      style: createControlStyle(),
      opacity: opacity.value,
    });
  }

  /** 挂载全部资源专题图层：行政区背景 → 现状地类 → 管控要素 → 拟用地范围 */
  function addResourceLayers(instance) {
    const data = resourceData.value;
    if (!data) return;

    instance.addLayer({
      id: RESOURCE_LAYER_IDS.LAND_USE,
      kind: LayerKind.VECTOR,
      groupType: LayerGroupType.DEFAULT,
      zIndex: 110,
      features: data.landuse,
      style: createLandUseStyle(),
      opacity: opacity.value,
    });

    const controlLayers = [
      { id: RESOURCE_LAYER_IDS.FARMLAND, features: data.farmland, zIndex: 121 },
      { id: RESOURCE_LAYER_IDS.ECO_REDLINE, features: data.ecoRedline, zIndex: 122 },
      { id: RESOURCE_LAYER_IDS.URBAN_BOUNDARY, features: data.urbanBoundary, zIndex: 123 },
    ];
    for (const layer of controlLayers) {
      instance.addLayer({
        id: layer.id,
        kind: LayerKind.VECTOR,
        groupType: LayerGroupType.DEFAULT,
        zIndex: layer.zIndex,
        features: layer.features,
        style: createControlStyle(),
        opacity: opacity.value,
      });
    }

    if (swipeOn.value) addPlanningLayer(instance);

    // 拟用地范围（含示例方案 A / B）始终完整显示，不随专题透明度变淡
    const parcelFeatures = data.parcels?.length ? data.parcels : data.parcel ? [data.parcel] : [];
    instance.addLayer({
      id: RESOURCE_LAYER_IDS.PARCEL,
      kind: LayerKind.VECTOR,
      groupType: LayerGroupType.DEFAULT,
      zIndex: 130,
      features: parcelFeatures,
      style: createParcelStyle(),
    });

    applyLayerVisibility(instance);
  }

  /** 地图点击：优先选中示例地块；点击省份只更新参考行政区 */
  function handleMapClick(event) {
    if (pickUpActive.value) return;
    const instance = kernel.value;
    if (!instance) return;

    const parcelFeature = instance.pickFeatureAt(event.pixel, {
      layerFilter: (layer) => layer.get('id') === RESOURCE_LAYER_IDS.PARCEL,
    });
    if (parcelFeature) {
      const parcel = findDemoParcelById(parcelFeature.getId?.() ?? parcelFeature.get('id'));
      if (parcel) selectDemoParcel(parcel, parcelFeature);
      return;
    }

    const provinceFeature = instance.pickFeatureAt(event.pixel, {
      layerFilter: (layer) => layer.get('id') === ADMIN_LAYER_ID,
    });
    if (provinceFeature) {
      selectAdminProvinceById(provinceFeature.get('gb') || provinceFeature.getId());
      return;
    }

    // 点在标注/草图/测量等交互要素上时保留当前选择
    const interactiveHit = instance.pickFeatureAt(event.pixel, {
      layerFilter: (layer) => {
        const layerId = layer.get('id') ?? '';
        return INTERACTIVE_LAYER_PREFIXES.some((prefix) => layerId.startsWith(prefix));
      },
    });
    if (interactiveHit) return;

    // 点空白地图：取消拟用地范围选择
    clearSelectedFeature();
    selected.value = null;
    resetPreflight();
  }

  /** 重建内核：投影切换时整体重建，最直观地验证投影处理 */
  function buildMap() {
    cancelCoordFrame();
    kernel.value?.destroy();
    selectedFeature = null;

    const instance = createKernel({
      kernel: 'openlayers',
      container: mapRef.value,
      projection: projection.value,
    });

    // 行政区参考底图，不参与专题配色
    instance.addLayer({
      id: ADMIN_LAYER_ID,
      kind: LayerKind.VECTOR,
      groupType: LayerGroupType.DEFAULT,
      zIndex: 5,
      features: provinces.value,
      style: createAdminBoundaryStyle(),
    });

    addResourceLayers(instance);
    instance.fitLonLatExtent(dataExtent.value);

    // 重建后恢复示例地块的选中高亮；绘制地块由工具层按 GeoJSON 重绘
    if (selected.value?.source === 'demo') {
      const feature = findParcelFeature(instance, selected.value.id);
      if (feature) {
        feature.set('selected', true);
        feature.changed();
        selectedFeature = feature;
      }
    }

    instance.on(KernelEvent.CLICK, handleMapClick);
    instance.on(KernelEvent.POINTER_MOVE, (event) => {
      scheduleCoord(instance.screenToLonLat(event.pixel));
    });

    kernel.value = instance;
  }

  function switchProjection(next) {
    if (projection.value === next) return;
    projection.value = next;
    buildMap();
  }

  /** 底图变化只更新署名；卫星影像在 4326 下由内核重投影，不再自动切投影 */
  function onBasemapChange(item) {
    if (item?.id) basemapId.value = item.id;
  }

  function toggleSwipe() {
    swipeOn.value = !swipeOn.value;
    const instance = kernel.value;
    if (!instance) return;

    if (swipeOn.value) {
      addPlanningLayer(instance);
    } else {
      instance.removeLayer(RESOURCE_LAYER_IDS.PLANNING);
    }
    applyLayerVisibility(instance);
  }

  function setOpacityValue(value) {
    const next = Number(value);
    if (!Number.isFinite(next)) return;
    opacity.value = Math.max(0.3, Math.min(1, next));
    const instance = kernel.value;
    if (!instance) return;
    const ids = [
      RESOURCE_LAYER_IDS.LAND_USE,
      RESOURCE_LAYER_IDS.FARMLAND,
      RESOURCE_LAYER_IDS.ECO_REDLINE,
      RESOURCE_LAYER_IDS.URBAN_BOUNDARY,
      RESOURCE_LAYER_IDS.PLANNING,
    ];
    for (const id of ids) {
      if (instance.getLayer?.(id)) instance.setLayerOpacity(id, opacity.value);
    }
  }

  function onOpacityChange(event) {
    setOpacityValue(event.target.value);
  }

  /** 地球面板拖动透明度：同步到二维专题图层与地球专题样式 */
  function onGlobeOpacityChange(value) {
    setOpacityValue(value);
  }

  /** 打开合规预检面板（主入口在左侧业务卡片的「合规预检」按钮） */
  function openAnalysis() {
    analysisRef.value?.openPanel?.();
  }

  /** 打开全局作品技术档案抽屉（窄屏隐藏右侧浮动标签时由「说明」按钮触发） */
  function openTechNotes() {
    window.dispatchEvent(new CustomEvent('tech-notes:open'));
  }

  /** Esc 收起当前工具浮层；输入框内的 Esc 交给输入框自己处理 */
  function onGlobalKeydown(event) {
    if (event.key !== 'Escape') return;
    const tag = event.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    closeActivePanel();
  }

  onMounted(() => {
    window.addEventListener('keydown', onGlobalKeydown);
    if (window.matchMedia('(max-width: 640px)').matches) controlOpen.value = false;

    provinces.value = loadProvinceFeatures();
    const resource = loadResourceLayers();
    resourceData.value = resource;

    // 初始视角同时覆盖全国行政区与资源专题数据
    dataExtent.value = mergeExtents(computeExtent(provinces.value), resource.extent);

    buildMap();
  });

  onBeforeUnmount(() => {
    window.removeEventListener('keydown', onGlobalKeydown);
    if (promptTimer) {
      clearTimeout(promptTimer);
      promptTimer = 0;
    }
    cancelCoordFrame();
    kernel.value?.destroy();
    kernel.value = null;
  });
</script>

<style scoped>
  .gis-demo {
    --ink: #0f172a;
    --muted: #64748b;
    --line: #e2e8f0;
    --brand: #047857;
    --brand-strong: #065f46;
    --panel-shadow: 0 10px 30px rgba(15, 23, 42, 0.12), 0 1px 2px rgba(15, 23, 42, 0.06);
    position: relative;
    width: 100%;
    height: 100vh;
    overflow: hidden;
    background: #eef2f1;
    color: var(--ink);
  }

  .gis-demo__map {
    width: 100%;
    height: 100%;
  }

  /* 二维地图及其挂件整体包一层，切到地球时隐藏但保留内核实例与尺寸 */
  .gis-demo__view {
    position: absolute;
    inset: 0;
  }

  .gis-demo__view.is-hidden {
    visibility: hidden;
    pointer-events: none;
  }

  .gis-demo__mode {
    position: absolute;
    top: 16px;
    left: 50%;
    z-index: 30;
    display: flex;
    gap: 2px;
    padding: 3px;
    border: 1px solid rgba(15, 23, 42, 0.06);
    border-radius: 11px;
    background: rgba(255, 255, 255, 0.96);
    box-shadow: var(--panel-shadow);
    transform: translateX(-50%);
  }

  .gis-demo__mode button {
    padding: 6px 16px;
    border: none;
    border-radius: 8px;
    background: transparent;
    font-size: 12px;
    font-weight: 500;
    color: #475569;
    cursor: pointer;
    transition: background-color 0.15s ease, color 0.15s ease;
  }

  .gis-demo__mode button:hover:not(.active) {
    background: #f1f5f9;
    color: #0f172a;
  }

  .gis-demo__mode button.active {
    background: #0f172a;
    color: #ffffff;
    font-weight: 600;
  }

  .gis-demo__guide {
    position: absolute;
    top: 62px;
    left: 50%;
    z-index: 32;
    display: flex;
    align-items: center;
    gap: 8px;
    max-width: min(520px, calc(100% - 32px));
    padding: 6px 10px;
    border-radius: 10px;
    background: #0f172a;
    box-shadow: 0 8px 24px rgba(15, 23, 42, 0.28);
    font-size: 12px;
    color: #f8fafc;
    transform: translateX(-50%);
  }

  .guide-step {
    flex: 0 0 auto;
    padding: 1px 6px;
    border-radius: 999px;
    background: #0fdc78;
    font-size: 10px;
    font-weight: 600;
    color: #004d26;
  }

  .guide-text {
    line-height: 16px;
  }

  .guide-close {
    flex: 0 0 auto;
    padding: 2px 6px;
    border: 1px solid rgba(248, 250, 252, 0.35);
    border-radius: 6px;
    background: transparent;
    font-size: 11px;
    color: #f8fafc;
    cursor: pointer;
    white-space: nowrap;
  }

  .gis-demo__prompt {
    position: absolute;
    top: 56px;
    left: 50%;
    z-index: 31;
    display: flex;
    align-items: center;
    gap: 8px;
    max-width: calc(100% - 32px);
    padding: 6px 10px;
    border: 1px solid #fcd34d;
    border-radius: 10px;
    background: #fffbeb;
    box-shadow: 0 6px 20px rgba(15, 23, 42, 0.16);
    transform: translateX(-50%);
    font-size: 12px;
    color: #92400e;
  }

  .prompt-btn {
    flex: 0 0 auto;
    padding: 3px 8px;
    border: 1px solid #f59e0b;
    border-radius: 6px;
    background: #ffffff;
    font-size: 11px;
    color: #b45309;
    cursor: pointer;
    white-space: nowrap;
  }

  .prompt-btn.primary {
    background: #f59e0b;
    color: #ffffff;
  }

  .panel {
    position: absolute;
    z-index: 10;
    padding: 14px 16px;
    border: 1px solid rgba(226, 232, 240, 0.95);
    border-radius: 14px;
    background: rgba(255, 255, 255, 0.96);
    box-shadow: var(--panel-shadow);
    backdrop-filter: blur(8px);
  }

  /* 左侧工作区：纵向弹性布局替代原来的固定 top 坐标，内容增高时自动顺延不压盖 */
  .gis-demo__rail {
    position: absolute;
    top: 16px;
    left: 16px;
    bottom: 64px;
    z-index: 12;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
    pointer-events: none;
  }

  .gis-demo__rail > * {
    flex: 0 0 auto;
    pointer-events: auto;
  }

  .gis-demo__coord-tools {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .gis-demo__legend {
    margin-top: auto;
  }

  .intro {
    position: relative;
    top: auto;
    left: auto;
    width: 280px;
  }

  .intro-kicker {
    margin: 0 0 6px;
    font-size: 10px;
    font-weight: 700;
    letter-spacing: 0.08em;
    color: var(--brand);
  }

  .intro-title {
    margin: 0 0 4px;
    font-size: 16px;
    font-weight: 700;
    letter-spacing: 0.01em;
    color: var(--ink);
  }

  .intro-sub {
    margin: 0;
    font-size: 11px;
    line-height: 16px;
    color: #7c8b9e;
  }

  .stats {
    margin: 10px 0 0;
    padding: 8px 10px;
    border: 1px solid #eef2f6;
    border-radius: 10px;
    background: #f8fafc;
    font-size: 12px;
  }

  .stats div {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 4px;
  }

  .stats div:last-child {
    margin-bottom: 0;
  }

  .stats dt {
    flex: 0 0 auto;
    color: #7c8b9e;
    white-space: nowrap;
  }

  .stats dd {
    margin: 0;
    overflow: hidden;
    text-align: right;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: 500;
    color: var(--ink);
    font-variant-numeric: tabular-nums;
  }

  .intro-actions {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 6px;
    margin-top: 10px;
  }

  .demo-parcel-btn,
  .guide-btn,
  .analysis-launch-btn {
    width: 100%;
    padding: 6px 8px;
    border-radius: 8px;
    font-size: 11.5px;
    font-weight: 500;
    white-space: nowrap;
    cursor: pointer;
    transition: background-color 0.15s ease, border-color 0.15s ease, box-shadow 0.15s ease;
  }

  .demo-parcel-btn {
    border: 1px solid #d1fae5;
    background: #ffffff;
    color: #047857;
  }

  .demo-parcel-btn:hover:not(:disabled) {
    border-color: #86efac;
    background: #f0fdf4;
  }

  .guide-btn {
    border: 1px solid #0f172a;
    background: #0f172a;
    color: #ffffff;
  }

  .guide-btn:hover:not(:disabled) {
    background: #1e293b;
  }

  .analysis-launch-btn {
    border: 1px solid #047857;
    background: #047857;
    color: #ffffff;
    box-shadow: 0 4px 12px rgba(4, 120, 87, 0.22);
  }

  .analysis-launch-btn:hover:not(:disabled) {
    border-color: #065f46;
    background: #065f46;
  }

  .demo-parcel-btn:disabled,
  .guide-btn:disabled,
  .analysis-launch-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .control {
    top: 16px;
    right: 60px;
    width: 280px;
    max-height: calc(100vh - 32px);
    overflow-y: auto;
    scrollbar-width: thin;
  }

  .control-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 10px;
  }

  .control.is-collapsed .control-head {
    margin-bottom: 0;
  }

  .control-title {
    margin: 0;
    font-size: 15px;
    font-weight: 700;
    color: var(--ink);
  }

  .control-head-actions {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .control-link,
  .control-toggle {
    padding: 2px 5px;
    border: none;
    border-radius: 6px;
    background: transparent;
    font-size: 11px;
    color: var(--muted);
    cursor: pointer;
  }

  .control-link {
    font-weight: 600;
    color: var(--brand);
  }

  .control-link:hover,
  .control-toggle:hover {
    background: #f1f5f9;
    color: var(--ink);
  }

  .control-body {
    display: flex;
    flex-direction: column;
  }

  .control-body > :last-child {
    margin-bottom: 0;
  }

  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 10px;
  }

  .row-label {
    font-size: 12px;
    color: var(--muted);
  }

  .layer-block {
    margin-bottom: 10px;
  }

  .layer-list {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 4px 8px;
    margin-top: 5px;
  }

  .layer-check {
    display: flex;
    align-items: center;
    gap: 5px;
    font-size: 12px;
    color: #475569;
    cursor: pointer;
  }

  .layer-check input {
    margin: 0;
    accent-color: #059669;
  }

  .layer-check input:disabled {
    cursor: not-allowed;
  }

  .layer-check input:disabled + span {
    color: #cbd5e1;
  }

  .segment {
    display: flex;
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    overflow: hidden;
  }

  .segment button {
    padding: 4px 10px;
    border: none;
    background: transparent;
    font-size: 12px;
    color: #475569;
    cursor: pointer;
  }

  .segment button.active {
    background: #047857;
    color: #ffffff;
    font-weight: 600;
  }

  button.wide {
    width: 150px;
    padding: 5px 8px;
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    background: #ffffff;
    font-size: 12px;
    color: #475569;
    cursor: pointer;
  }

  .slider {
    width: 150px;
  }

  /* 右下角：缩放与出图与右侧图层栏对齐，给右侧技术档案标签留出槽位 */
  .gis-demo__zoom {
    position: absolute;
    right: 60px;
    bottom: 64px;
    z-index: 10;
  }

  .gis-demo :deep(.map-print .is-bottom-right) {
    right: 60px;
  }

  .gis-demo__attribution {
    position: absolute;
    left: 50%;
    bottom: 8px;
    z-index: 10;
    transform: translateX(-50%);
    margin: 0;
    padding: 2px 8px;
    border-radius: 4px;
    background: rgba(255, 255, 255, 0.82);
    font-size: 10px;
    line-height: 14px;
    color: #475569;
    white-space: nowrap;
    pointer-events: none;
  }

  /* 短屏桌面：收起统计与副标题，让左侧工作区完整落在视口内 */
  @media (max-height: 760px) and (min-width: 1025px) {
    .intro-sub,
    .stats {
      display: none;
    }

    .gis-demo__rail {
      gap: 6px;
    }
  }

  /* 平板及以下：压缩左右面板，隐藏统计信息；右侧预留技术档案标签槽位 */
  @media (max-width: 1024px) {
    .intro,
    .control {
      width: 220px;
      padding: 10px 12px;
    }

    .intro-sub,
    .stats {
      display: none;
    }

    .control {
      right: 56px;
    }

    .layer-list {
      grid-template-columns: 1fr;
    }

    .gis-demo__zoom {
      right: 56px;
    }

    .gis-demo :deep(.map-print .is-bottom-right) {
      right: 56px;
    }
  }

  /* 手机宽度：工作区与图层卡各占半屏，控制卡默认折叠，底部控件让出技术档案标签 */
  @media (max-width: 640px) {
    .gis-demo__rail {
      top: 8px;
      left: 8px;
      bottom: 70px;
      gap: 8px;
    }

    .intro,
    .control {
      width: calc(50vw - 16px);
      max-width: 188px;
      padding: 8px 10px;
      border-radius: 12px;
    }

    .control {
      top: 8px;
      right: 8px;
      max-height: calc(100vh - 210px);
    }

    .intro-kicker,
    .intro-sub,
    .stats {
      display: none;
    }

    .intro-title {
      margin-bottom: 0;
      font-size: 13px;
    }

    .control-title {
      font-size: 13px;
    }

    .intro-actions {
      gap: 4px;
      margin-top: 6px;
    }

    .demo-parcel-btn,
    .guide-btn,
    .analysis-launch-btn {
      padding: 5px 4px;
      border-radius: 7px;
      font-size: 10.5px;
    }

    .control-head {
      margin-bottom: 8px;
    }

    .control-link,
    .control-toggle {
      padding: 1px 3px;
      font-size: 10.5px;
    }

    .row {
      flex-wrap: wrap;
      gap: 4px;
      margin-bottom: 8px;
    }

    .segment button {
      padding: 4px 6px;
    }

    .wide,
    .slider {
      width: 110px;
    }

    .layer-list {
      gap: 3px 6px;
    }

    .layer-check {
      font-size: 11px;
    }

    .gis-demo__coord-tools {
      flex-direction: row;
      gap: 6px;
    }

    .gis-demo__coord-tools :deep(.trigger) {
      padding: 5px 7px;
      font-size: 11px;
    }

    .gis-demo__mode {
      top: auto;
      bottom: 26px;
    }

    .gis-demo__zoom {
      right: 8px;
      bottom: 64px;
    }

    .gis-demo :deep(.map-print .is-bottom-right) {
      right: 12px;
    }

    .gis-demo :deep(.map-sign .is-bottom-left) {
      left: 12px;
    }

    .gis-demo__attribution {
      bottom: 2px;
      max-width: calc(100% - 16px);
      padding: 1px 6px;
      overflow: hidden;
      font-size: 9px;
      line-height: 13px;
      text-overflow: ellipsis;
    }

    .gis-demo__guide {
      top: auto;
      right: 8px;
      bottom: 104px;
      left: 8px;
      max-width: none;
      justify-content: space-between;
      transform: none;
    }
  }

  /* 地球模式窄屏说明入口：仅在技术档案浮条隐藏时显示 */
  .gis-demo__notes-btn {
    display: none;
  }

  @media (max-width: 720px) {
    .gis-demo__notes-btn {
      position: absolute;
      right: 12px;
      bottom: 56px;
      z-index: 35;
      display: flex;
      align-items: center;
      padding: 6px 10px;
      border: 1px solid rgba(110, 165, 235, 0.35);
      border-radius: 999px;
      background: rgba(10, 18, 32, 0.84);
      font-size: 11px;
      color: #e8eefc;
      cursor: pointer;
    }
  }

  /* 极矮视口（如横屏小窗）：左栏允许内部滚动，避免工具与图例溢出视口 */
  @media (max-width: 640px) and (max-height: 520px) {
    .gis-demo__rail {
      overflow-y: auto;
      padding-right: 2px;
      scrollbar-width: none;
    }

    .gis-demo__rail::-webkit-scrollbar {
      display: none;
    }
  }
</style>
