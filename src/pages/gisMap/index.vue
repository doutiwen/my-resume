<template>
  <div class="gis-demo">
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
    <CoordinatePickUp class="gis-demo__pickup" :kernel="kernel" />
    <ToolTik class="gis-demo__toolkit" :kernel="kernel">
      <Measure :kernel="kernel" type="distance" @complete="onMeasure" />
      <Measure :kernel="kernel" type="area" @complete="onMeasure" />
    </ToolTik>

    <!-- 左下：图例（与分级设色共用同一套分档） -->
    <Legend class="gis-demo__legend" :groups="legendGroups" />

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
    />

    <!-- 右下：缩放与底图 -->
    <Zoom class="gis-demo__zoom" :kernel="kernel" :extent="dataExtent" />
    <BasemapControl class="gis-demo__basemap" :kernel="kernel" :data="basemaps" />
  </div>
</template>

<script setup>
  import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from 'vue';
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
  import { createChoropleth, createOutlineStyle } from './common/demo/layerStyle.js';
  import { computeExtent, loadProvinceFeatures } from './common/demo/useGeoJson.js';

  defineOptions({ name: 'gis-map-demo' });

  const LAYER_ID = 'provinces';
  const SWIPE_LAYER_ID = 'provinces-mono';

  const basemaps = createDemoBasemaps();

  const mapRef = ref(null);
  const kernel = shallowRef(null);
  const provinces = shallowRef([]);
  const dataExtent = shallowRef(null);

  const projection = ref(ProjectionCode.EPSG_4326);
  const choropleth = ref(true);
  const swipeOn = ref(false);
  const opacity = ref(1);

  const coordText = ref('—');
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
  }

  let selectedFeature = null;

  /** 重建内核：投影切换时整体重建，最直观地验证投影处理 */
  function buildMap() {
    kernel.value?.destroy();
    selectedFeature = null;
    selected.value = null;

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

    instance.on(KernelEvent.CLICK, (event) => {
      const feature = instance.pickFeatureAt(event.pixel);

      if (selectedFeature) {
        selectedFeature.set('selected', false);
        selectedFeature.changed();
        selectedFeature = null;
      }

      if (!feature) {
        selected.value = null;
        return;
      }

      feature.set('selected', true);
      feature.changed();
      selectedFeature = feature;
      // 分析需要经纬度几何：按 id 从原始数据里取回来，不接触引擎对象
      const id = feature.get('gb') || feature.getId();
      const province = provinces.value.find((item) => item.id === id);
      selected.value = province
        ? {
            id,
            name: province.properties.name,
            area: province.properties.area,
            geometry: province.geometry,
          }
        : null;
    });

    instance.on(KernelEvent.POINTER_MOVE, (event) => {
      const lonLat = instance.screenToLonLat(event.pixel);
      coordText.value = lonLat ? `${lonLat[0].toFixed(4)}°E, ${lonLat[1].toFixed(4)}°N` : '—';
    });

    kernel.value = instance;
  }

  function switchProjection(next) {
    if (projection.value === next) return;
    projection.value = next;
    buildMap();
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
  }

  function onMeasure(result) {
    measureText.value = result?.detail ? `${result.text}（${result.detail}）` : result?.text ?? '—';
  }

  onMounted(() => {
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
  .gis-demo__zoom,
  .gis-demo__basemap {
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

  /* 右下角自下而上：出图触发、缩放、底图 */
  .gis-demo__zoom {
    right: 16px;
    bottom: 64px;
  }

  .gis-demo__basemap {
    right: 16px;
    bottom: 216px;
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

  /* 手机宽度：图例会与出图面板抢左下角，先让位给工具 */
  @media (max-width: 640px) {
    .intro,
    .control {
      width: 176px;
    }

    .gis-demo__legend {
      display: none;
    }
  }
</style>
