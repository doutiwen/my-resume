<template>
  <div class="gis-demo">
    <!-- 用 visibility 隐藏而不是 display:none，保证返回地图时 OpenLayers 尺寸不失效 -->
    <div :class="['gis-demo__view', { 'is-hidden': viewMode !== 'map' }]">
      <div ref="mapRef" class="gis-demo__map"></div>

    <!-- 左上：说明与实时读数 -->
    <section class="panel intro">
      <h1 class="intro-title">OpenLayers 空间分析演示</h1>
      <p class="intro-sub">34 个省级行政区 · 测地面积分级设色 · 零依赖空间分析内核</p>

      <dl class="stats">
        <div>
          <dt>要素数</dt>
          <dd>{{ stats.count }}</dd>
        </div>
        <div>
          <dt>面积区间</dt>
          <dd>{{ stats.rangeText }}</dd>
        </div>
        <div>
          <dt>数据范围</dt>
          <dd>{{ stats.bboxText }}</dd>
        </div>
        <div>
          <dt>当前坐标</dt>
          <dd>{{ coordText }}</dd>
        </div>
        <div>
          <dt>选中区域</dt>
          <dd>{{ selectedText }}</dd>
        </div>
        <div>
          <dt>最近测量</dt>
          <dd>{{ measureText }}</dd>
        </div>
      </dl>
    </section>

    <!-- 左侧：坐标工具与工具栏 -->
    <CoordinateLocate class="gis-demo__locate" :kernel="kernel" />
    <CoordinatePickUp
      class="gis-demo__pickup"
      :kernel="kernel"
      @state-change="onPickUpStateChange"
    />
    <ToolTik
      class="gis-demo__toolkit"
      :kernel="kernel"
      @draw-complete="onSketchComplete"
      @clear="onSketchClear"
    >
      <Measure :kernel="kernel" type="distance" @complete="onMeasure" />
      <Measure :kernel="kernel" type="area" @complete="onMeasure" />
    </ToolTik>

    <!-- 左下：图例（默认收起成入口按钮，与分级设色共用同一套分档） -->
    <Legend class="gis-demo__legend" :groups="legendGroups" :default-open="false" />

    <!-- 右上：视图与图层控制 -->
    <section class="panel control">
      <h2 class="control-title">视图与图层</h2>

      <div class="row">
        <span class="row-label">视图投影</span>
        <div class="segment">
          <button
            type="button"
            :class="{ active: projection === ProjectionCode.EPSG_4326 }"
            @click="switchProjection(ProjectionCode.EPSG_4326)"
          >
            4326
          </button>
          <button
            type="button"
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
          active-id="satellite"
          inline
          @change="onBasemapChange"
        />
      </div>

      <div class="row">
        <span class="row-label">分级设色</span>
        <button type="button" class="wide" @click="toggleChoropleth">
          {{ choropleth ? '按测地面积（开）' : '仅描边（关）' }}
        </button>
      </div>

      <div class="row">
        <span class="row-label">卷帘对比</span>
        <button type="button" class="wide" @click="toggleSwipe">
          {{ swipeOn ? '已开启' : '已关闭' }}
        </button>
      </div>

      <div class="row">
        <span class="row-label">图层透明度</span>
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
    </section>

    <!-- 卷帘对比：左侧分级设色 vs 右侧单色 -->
    <MapSwipe
      v-if="swipeOn && kernel"
      :kernel="kernel"
      :left-layer-id="LAYER_ID"
      :right-layer-id="SWIPE_LAYER_ID"
    />

    <!-- 标注与出图：两个自带触发的浮层工具 -->
    <MapSign :kernel="kernel" placement="bottom-left" storage-key="gisMap:markers" />
    <MapPrint
      :kernel="kernel"
      placement="bottom-right"
      :legend-groups="legendGroups"
      footer-text="OpenLayers 空间分析演示"
    />

    <!-- 空间分析：查询 → 缓冲 → 叠加 → 聚合，全在 Worker 里跑 -->
    <Analysis
      :kernel="kernel"
      :features="provinces"
      :selected="selected"
      placement="top-right"
      :offset-y="252"
      @complete="onAnalysisComplete"
      @clear="onAnalysisClear"
    />

    <!-- 右下：缩放 -->
    <Zoom class="gis-demo__zoom" :kernel="kernel" :extent="dataExtent" />

    <!-- 在线底图的版权署名 -->
    <p v-if="attributionText" class="gis-demo__attribution">{{ attributionText }}</p>
    </div>

    <!-- 地球模式：Cesium 懒加载，切走即销毁 -->
    <GlobeView
      v-if="viewMode === 'globe'"
      :features="provinces"
      :selected-id="selected?.id ?? null"
      :analysis-overlay="analysisResult"
      :basemap-id="basemapId"
      :choropleth="choropleth"
      :opacity="opacity"
      :choropleth-colors="DEFAULT_COLORS"
      @select="onGlobeSelect"
    />

    <!-- 全景模式：展示全景成像原理的演示 -->
    <PanoramaDemo v-else-if="viewMode === 'panorama'" />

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
  import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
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
  import { DEFAULT_COLORS, createChoropleth, createOutlineStyle } from './common/demo/layerStyle.js';
  import { computeExtent, loadProvinceFeatures } from './common/demo/useGeoJson.js';
  import { geodesicArea } from './common/analysis/geo/geodesic.js';
  import { closeActivePanel } from './common/panelRegistry.js';
  import { isLowEndDevice, supportsWebGL2 } from './common/globe/deviceCapability.js';

  // 地球/全景只在切换时加载，避免首屏引入 Cesium 与 three 全景代码
  const GlobeView = defineAsyncComponent(() => import('./common/globe/index.vue'));
  const PanoramaDemo = defineAsyncComponent(() => import('./common/panorama/index.vue'));

  /** 视图模式：二维地图 / Cesium 地球 / 全景原理演示 */
  const VIEW_MODES = [
    { id: 'map', label: '地图' },
    { id: 'globe', label: '地球' },
    { id: 'panorama', label: '全景' },
  ];

  defineOptions({ name: 'gis-map-demo' });

  const LAYER_ID = 'provinces';
  const SWIPE_LAYER_ID = 'provinces-mono';
  /** 允许被点选的图层：省级面与卷帘右侧的同源对照层 */
  const PICKABLE_LAYER_IDS = new Set([LAYER_ID, SWIPE_LAYER_ID]);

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
  const provinces = shallowRef([]);
  const dataExtent = shallowRef(null);

  const projection = ref(ProjectionCode.EPSG_3857);
  const choropleth = ref(true);
  const swipeOn = ref(false);
  // 卫星影像底图下默认降低填充不透明度，让影像透出来
  const opacity = ref(0.72);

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
  // 选中要素要跨线程送进 Worker，用 shallowRef 避免被包成 Proxy
  const selected = shallowRef(null);
  const measureText = ref('—');
  const legendGroups = ref([]);

  const stats = ref({ count: 0, rangeText: '—', bboxText: '—' });

  /** 面积统一用 km² 展示 */
  function formatArea(areaInSquareMeters) {
    if (!Number.isFinite(areaInSquareMeters)) return '—';
    return `${(areaInSquareMeters / 1e6).toLocaleString('zh-CN', { maximumFractionDigits: 0 })} km²`;
  }

  const selectedText = computed(() =>
    selected.value ? `${selected.value.name} · ${formatArea(selected.value.area)}` : '点击地图拾取'
  );

  /** 在线底图的版权署名 */
  const attributionText = computed(() => {
    if (basemapId.value === 'satellite') return '影像 © Esri, Maxar, Earthstar Geographics';
    if (basemapId.value === 'terrain') return '地形 © Esri, HERE, Garmin, USGS';
    if (basemapId.value === 'street') return '街道 © Esri, HERE, Garmin';
    return '';
  });
  /** 分档区间的可读标签 */
  function formatBucketLabel(bucket) {
    const { min, max } = bucket;
    if (min === null || min === undefined) return `≤ ${formatArea(max)}`;
    if (max === null || max === undefined) return `> ${formatArea(min)}`;
    return `${formatArea(min)} ~ ${formatArea(max)}`;
  }

  /**
   * 分级设色与图例共用同一套分档
   * 避免「地图配色」和「图例配色」各算一遍导致对不上
   */
  function buildStyle() {
    if (!choropleth.value) {
      legendGroups.value = [];
      return createOutlineStyle();
    }

    const { style, buckets } = createChoropleth({
      values: provinces.value.map((item) => item.properties.area),
      field: 'area',
    });

    legendGroups.value = [
      {
        name: '测地面积',
        entries: buckets.map((bucket) => ({
          color: bucket.color,
          label: formatBucketLabel(bucket),
        })),
      },
    ];

    return style;
  }

  /** 卷帘右侧的对照图层：单色渲染同一批要素 */
  function addSwipeLayer(instance) {
    instance.addLayer({
      id: SWIPE_LAYER_ID,
      kind: LayerKind.VECTOR,
      groupType: LayerGroupType.DEFAULT,
      zIndex: 101,
      features: provinces.value,
      style: {
        fillColor: 'rgba(148, 163, 184, 0.9)',
        strokeColor: 'rgba(71, 85, 105, 0.6)',
        strokeWidth: 1,
      },
    });
    // 与左侧分级设色层保持同一透明度
    instance.setLayerOpacity(SWIPE_LAYER_ID, opacity.value);
  }

  let selectedFeature = null;
  let sketchSeq = 0;
  /** 2D 空间分析的最新结果，切到地球时直接复用 */
  const analysisResult = ref(null);

  /** 清除省份高亮 */
  function clearSelectedFeature() {
    if (!selectedFeature) return;
    selectedFeature.set('selected', false);
    selectedFeature.changed();
    selectedFeature = null;
  }

  /** 2D / 地球共用的选中入口：同步高亮、统计卡和分析对象 */
  function selectProvinceById(id) {
    const province = provinces.value.find((item) => item.id === id);
    if (!province) return;

    clearSelectedFeature();
    const source = kernel.value?.getLayer?.(LAYER_ID)?.getSource?.();
    const feature =
      source
        ?.getFeatures?.()
        .find((item) => (item.get('gb') || item.getId()) === id) ?? null;
    if (feature) {
      feature.set('selected', true);
      feature.changed();
      selectedFeature = feature;
    }

    selected.value = {
      id,
      name: province.properties.name,
      area: province.properties.area,
      geometry: province.geometry,
    };
  }

  /** 地球点击省份：回写二维选中状态 */
  function onGlobeSelect(payload) {
    if (!payload?.id) return;
    selectProvinceById(payload.id);
  }

  /** 分析完成：把交集碎片与缓冲范围一起交给地球做 3D 展示 */
  function onAnalysisComplete(payload) {
    const features = payload?.overlayFeatures ?? [];
    const bufferFeatures = payload?.bufferFeatures ?? [];
    analysisResult.value =
      features.length || bufferFeatures.length
        ? { type: 'FeatureCollection', features, bufferFeatures }
        : null;
  }

  function onAnalysisClear() {
    analysisResult.value = null;
  }

  /** 绘制完成后，把面作为空间分析对象 */
  function onSketchComplete(payload) {
    const geometry = payload?.geometry;
    // 圆与矩形已由内核采样成 Polygon，点、线不参与分析
    if (geometry?.type !== 'Polygon') return;

    clearSelectedFeature();
    sketchSeq += 1;
    selected.value = {
      id: `sketch-${sketchSeq}`,
      name: `绘制图形 ${sketchSeq}`,
      area: geodesicArea(geometry),
      geometry,
      kind: 'sketch',
    };
  }

  /** 清除草图时同步取消草图分析对象 */
  function onSketchClear() {
    if (selected.value?.kind === 'sketch') selected.value = null;
  }

  /** 重建内核：投影切换时整体重建，最直观地验证投影处理 */
  function buildMap() {
    // 投影切换会重建内核，先记住当前选中的省份，重建后按 id 找回并高亮
    const keepSelectedId = selected.value?.id ?? null;
    cancelCoordFrame();
    kernel.value?.destroy();
    selectedFeature = null;

    const instance = createKernel({
      kernel: 'openlayers',
      container: mapRef.value,
      projection: projection.value,
    });

    instance.addLayer({
      id: LAYER_ID,
      kind: LayerKind.VECTOR,
      groupType: LayerGroupType.DEFAULT,
      features: provinces.value,
      style: buildStyle(),
    });
    // 重建内核后需要把卷帘的对照图层补回来
    if (swipeOn.value) addSwipeLayer(instance);
    instance.setLayerOpacity(LAYER_ID, opacity.value);
    instance.fitLonLatExtent(dataExtent.value);

    // 尽量保留选中状态：统计卡与分析对象不会因为切投影而丢
    if (keepSelectedId !== null) {
      const source = instance.getLayer?.(LAYER_ID)?.getSource?.();
      const feature =
        source
          ?.getFeatures?.()
          .find((item) => (item.get('gb') || item.getId()) === keepSelectedId) ?? null;

      if (feature) {
        feature.set('selected', true);
        feature.changed();
        selectedFeature = feature;
      } else if (selected.value?.kind !== 'sketch') {
        // 草图选择保留：几何本身是经纬度 GeoJSON，子组件会在新内核上重绘草图
        selected.value = null;
      }
    }

    instance.on(KernelEvent.CLICK, (event) => {
      // 坐标拾取模式下，点击只取坐标，不切换选中
      if (pickUpActive.value) return;
      // 只拾取省份图层，避免点到标注、测量线、草图或分析叠加面时把选中清空
      const feature = instance.pickFeatureAt(event.pixel, {
        layerFilter: (layer) => PICKABLE_LAYER_IDS.has(layer.get('id')),
      });

      clearSelectedFeature();

      if (!feature) {
        // 点在标注/草图/测量等非省份要素上时保留当前选中，只有点空白地图才取消
        const interactiveHit = instance.pickFeatureAt(event.pixel, {
          layerFilter: (layer) => !PICKABLE_LAYER_IDS.has(layer.get('id')),
        });
        if (!interactiveHit) selected.value = null;
        return;
      }

      // 分析需要经纬度几何：按 id 从原始数据里取回来，不接触引擎对象
      const id = feature.get('gb') || feature.getId();
      selectProvinceById(id);
    });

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

  function toggleChoropleth() {
    choropleth.value = !choropleth.value;
    kernel.value?.setLayerStyle(LAYER_ID, buildStyle());
  }

  function toggleSwipe() {
    swipeOn.value = !swipeOn.value;
    const instance = kernel.value;
    if (!instance) return;

    if (swipeOn.value) {
      addSwipeLayer(instance);
    } else {
      instance.removeLayer(SWIPE_LAYER_ID);
    }
  }

  function onOpacityChange(event) {
    opacity.value = Number(event.target.value);
    kernel.value?.setLayerOpacity(LAYER_ID, opacity.value);
    // 卷帘右侧的对照层同步，避免两边亮度对不上
    kernel.value?.setLayerOpacity(SWIPE_LAYER_ID, opacity.value);
  }

  function onMeasure(result) {
    measureText.value = result?.detail ? `${result.text}（${result.detail}）` : result?.text ?? '—';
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

    provinces.value = loadProvinceFeatures();
    dataExtent.value = computeExtent(provinces.value);

    const areas = provinces.value.map((item) => item.properties.area);
    const minArea = Math.min(...areas);
    const maxArea = Math.max(...areas);
    const [minX, minY, maxX, maxY] = dataExtent.value ?? [0, 0, 0, 0];

    stats.value = {
      count: provinces.value.length,
      rangeText: `${formatArea(minArea)} ~ ${formatArea(maxArea)}`,
      bboxText: `${minX.toFixed(1)} ~ ${maxX.toFixed(1)}°E, ${minY.toFixed(1)} ~ ${maxY.toFixed(1)}°N`,
    };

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
    position: relative;
    width: 100%;
    height: 100vh;
    overflow: hidden;
    background: #f4f6f5;
  }

  .gis-demo__map {
    width: 100%;
    height: 100%;
  }

  /* 二维地图及其挂件整体包一层，切到地球/全景时隐藏但保留内核实例与尺寸 */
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
    border-radius: 10px;
    background: #ffffff;
    box-shadow: 0 6px 20px rgba(15, 23, 42, 0.16);
    transform: translateX(-50%);
  }

  .gis-demo__mode button {
    padding: 5px 14px;
    border: none;
    border-radius: 7px;
    background: transparent;
    font-size: 12px;
    color: #475569;
    cursor: pointer;
  }

  .gis-demo__mode button.active {
    background: #0fdc78;
    color: #004d26;
    font-weight: 600;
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
    border-radius: 12px;
    background: #ffffff;
    box-shadow: 0 6px 24px rgba(15, 23, 42, 0.12);
  }

  .intro {
    top: 16px;
    left: 16px;
    width: 268px;
  }

  .intro-title {
    margin: 0 0 4px;
    font-size: 15px;
    font-weight: 600;
    color: #0f172a;
  }

  .intro-sub {
    margin: 0;
    font-size: 11px;
    line-height: 16px;
    color: #94a3b8;
  }

  .stats {
    margin: 10px 0 0;
    padding: 10px 0 0;
    border-top: 1px solid #e2e8f0;
    font-size: 12px;
  }

  .stats div {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    margin-bottom: 6px;
  }

  .stats dt {
    flex: 0 0 auto;
    color: #94a3b8;
    white-space: nowrap;
  }

  .stats dd {
    margin: 0;
    text-align: right;
    color: #0f172a;
    font-variant-numeric: tabular-nums;
  }

  .control {
    top: 16px;
    right: 16px;
    width: 268px;
  }

  .control-title {
    margin: 0 0 12px;
    font-size: 15px;
    font-weight: 600;
    color: #0f172a;
  }

  .row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 10px;
  }

  .row-label {
    font-size: 13px;
    color: #475569;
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
    background: #0fdc78;
    color: #004d26;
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

  .gis-demo__locate,
  .gis-demo__pickup,
  .gis-demo__toolkit,
  .gis-demo__legend,
  .gis-demo__zoom {
    position: absolute;
    z-index: 10;
  }

  /* 左侧一列：标题卡下方依次排布 */
  .gis-demo__locate {
    left: 16px;
    top: 236px;
  }

  .gis-demo__pickup {
    left: 16px;
    top: 284px;
  }

  .gis-demo__toolkit {
    left: 16px;
    top: 332px;
  }

  /* 图例放在左下，给标注触发按钮留出 44px */
  .gis-demo__legend {
    left: 16px;
    bottom: 60px;
  }

  /* 右下角：缩放 */
  .gis-demo__zoom {
    right: 16px;
    bottom: 64px;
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

  /* 窄屏：收起统计与副标题，优先保证地图与控件的可操作性 */
  @media (max-width: 1024px) {
    .intro,
    .control {
      width: 208px;
      padding: 10px 12px;
    }

    .intro-sub,
    .stats {
      display: none;
    }

    .gis-demo__locate {
      top: 96px;
    }

    .gis-demo__pickup {
      top: 144px;
    }

    .gis-demo__toolkit {
      top: 192px;
    }
  }

  /* 手机宽度：压缩面板宽度，图例保留入口但默认收起 */
  @media (max-width: 640px) {
    .intro,
    .control {
      width: 176px;
    }
  }
</style>
