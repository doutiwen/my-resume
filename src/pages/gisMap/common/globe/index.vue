<template>
  <div class="globe-view">
    <div ref="containerRef" class="globe-view__canvas"></div>

    <div v-if="loading" class="globe-view__loading" role="status">
      <span class="globe-view__spinner" aria-hidden="true"></span>
      正在加载地球…
    </div>

    <section class="globe-view__panel">
      <header class="globe-view__panel-head">
        <div>
          <p class="globe-view__kicker">WEBGIS · 用地合规一张图</p>
          <h2 class="globe-view__title">地球视图</h2>
        </div>
        <button
          type="button"
          class="globe-view__collapse"
          :aria-expanded="!panelCollapsed"
          :aria-label="panelCollapsed ? '展开地球面板' : '收起地球面板'"
          @click="panelCollapsed = !panelCollapsed"
        >
          {{ panelCollapsed ? '展开' : '收起' }}
        </button>
      </header>
      <div v-show="!panelCollapsed" class="globe-view__panel-body">
        <div class="globe-view__actions">
          <button type="button" class="globe-view__demo-btn" @click="emit('use-demo', 'A')">
            示例 A
          </button>
          <button type="button" class="globe-view__demo-btn" @click="emit('use-demo', 'B')">
            示例 B
          </button>
          <button type="button" class="globe-view__guide-btn" @click="emit('run-guide')">
            一键体验
          </button>
          <button type="button" class="globe-view__primary-btn" @click="emit('open-analysis')">
            合规预检
          </button>
        </div>

        <p v-if="parcel" class="globe-view__parcel">拟用地：{{ parcel.name }}</p>

        <div class="globe-view__field">
          <label class="globe-view__label" for="globe-basemap">底图</label>
          <select
            id="globe-basemap"
            class="globe-view__select"
            :value="basemapId"
            @change="onBasemapSelect"
          >
            <option value="satellite">卫星影像</option>
            <option value="street">街道图</option>
            <option value="terrain">地形</option>
            <option value="light">浅色</option>
          </select>
        </div>

        <div class="globe-view__field">
          <span class="globe-view__label">专题图层</span>
          <div class="globe-view__layers">
            <label v-for="layer in CHECK_LAYERS" :key="layer.key" class="globe-view__check">
              <input
                type="checkbox"
                :checked="isLayerVisible(layer.key)"
                @change="onToggleLayer(layer.key, $event.target.checked)"
              />
              <span>{{ layer.name }}</span>
            </label>
          </div>
        </div>

        <div class="globe-view__field">
          <label class="globe-view__label" for="globe-opacity">专题透明度</label>
          <input
            id="globe-opacity"
            class="globe-view__range"
            type="range"
            min="0.3"
            max="1"
            step="0.05"
            :value="opacity"
            @input="onOpacityInput"
          />
        </div>

        <p class="globe-view__note">
          三维球体采用 WGS 84；二维投影设置仅作用于地图。绘制 / 测量 / 标注 / 出图请切回地图。
        </p>

        <details class="globe-view__more">
          <summary>背景参考与演示</summary>
          <label class="globe-view__check">
            <input v-model="showProvinceLabels" type="checkbox" />
            <span>省名</span>
          </label>
          <label class="globe-view__check">
            <input v-model="showCities" type="checkbox" />
            <span>城市</span>
          </label>
          <label class="globe-view__check">
            <input v-model="showRoads" type="checkbox" />
            <span>路网</span>
          </label>
          <label class="globe-view__check">
            <input v-model="showColumns" type="checkbox" />
            <span>省份面积柱体（演示）</span>
          </label>
        </details>

        <label v-if="hasAnalysisResult" class="globe-view__check globe-view__focus">
          <input v-model="focusPreflight" type="checkbox" />
          <span>只看预检结果</span>
        </label>
        <div v-if="analysisOverlay?.conclusion" class="globe-view__result">
          <p class="globe-view__coverage">预检结论：{{ analysisOverlay.conclusion.title }}</p>
          <p v-if="analysisOverlay.score" class="globe-view__tip">
            综合得分 {{ scoreText(analysisOverlay.score) }}
            <template v-if="analysisOverlay.keyFactor">
              · 关键因素：{{ analysisOverlay.keyFactor }}
            </template>
          </p>
          <p
            v-if="analysisOverlay.features?.length || analysisOverlay.bufferFeatures?.length"
            class="globe-view__tip"
          >
            颜色=占压类型，柱高=占压面积；淡橙体为外扩范围
          </p>
        </div>

        <div v-if="suggestion" class="globe-view__suggestion">
          <p class="globe-view__suggestion-title">避让建议方案</p>
          <p class="globe-view__tip">
            剩余 {{ suggestion.areaText ?? formatArea(suggestion.area) }}
            <template v-if="suggestion.avoidance?.remainingRatioText">
              （{{ suggestion.avoidance.remainingRatioText }}）
            </template>
            · 绿色边界
          </p>
          <p v-if="suggestion.score" class="globe-view__tip">
            建议方案得分 {{ scoreText(suggestion.score) }}
          </p>
          <p v-if="suggestion.conclusion" class="globe-view__tip">
            建议结论：{{ suggestion.conclusion.title }}
          </p>
        </div>

        <p v-if="comparison" class="globe-view__compare">{{ comparison.summary }}</p>
        <p v-if="pickedCoverage" class="globe-view__coverage">
          {{ pickedCoverage.name }} · 占压 {{ pickedCoverage.areaText }}（{{ pickedCoverage.percent }}%）
        </p>
        <p v-if="selected" class="globe-view__selected">
          {{ selected.name }}
          <span v-if="selected.area"> · {{ formatArea(selected.area) }}</span>
        </p>
        <p v-else-if="!pickedCoverage && !parcel" class="globe-view__tip">
          点击省份、示例地块或预检柱体查看信息
        </p>
      </div>
    </section>

    <p v-if="error" class="globe-view__error">{{ error }}</p>
    <p class="globe-view__hint">拖拽旋转 · 滚轮缩放 · 右键平移</p>
  </div>
</template>

<script setup>
  import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import {
    MAX_COLUMN_HEIGHT,
    columnHeightForArea,
  } from './globeMath.js';
  import { CHECK_LAYERS } from '../demo/resourceLayers.js';
  import { LAND_USE_CATEGORIES, PARCEL_STYLE } from '../domain/landUse.js';
  import {
    buildPreflightEntries,
    bufferHeightForDistance,
    easeOutCubic,
  } from './analysisSymbology.js';

  defineOptions({ name: 'gis-globe-view' });

  const props = defineProps({
    /** 省级要素：{ id, properties, geometry }，经纬度 GeoJSON */
    features: { type: Array, default: () => [] },
    /** 与二维共享的资源专题数据：landuse / farmland / ecoRedline / urbanBoundary / parcels */
    resourceData: { type: Object, default: null },
    /** 专题图层显隐状态，与二维右侧图层控制共用 */
    layerVisibility: { type: Object, default: () => ({}) },
    /** 与二维地图共享的选中 id */
    selectedId: { type: [String, Number], default: null },
    /** 二维合规预检结果：{ features, bufferFeatures, conclusion, score, keyFactor } */
    analysisOverlay: { type: Object, default: null },
    /** 智能避让建议：含 parcelGeometry、避让图斑、结论与得分 */
    suggestion: { type: Object, default: null },
    /** 双方案比选摘要 */
    comparison: { type: Object, default: null },
    /** 当前拟用地范围：{ id, name, geometry }，在地球上高亮边界并用于方案 B 定位 */
    parcel: { type: Object, default: null },
    /** 与二维地图同步的底图 id */
    basemapId: { type: String, default: 'satellite' },
    opacity: { type: Number, default: 0.72 },
  });

  const emit = defineEmits([
    'select',
    'select-parcel',
    'toggle-layer',
    'opacity-change',
    'basemap-change',
    'use-demo',
    'run-guide',
    'open-analysis',
  ]);

  /** 主要城市：major 城市在初始视角就显示标注，其余放大后显示 */
  const CITIES = [
    { name: '北京', lon: 116.407, lat: 39.904, major: true },
    { name: '上海', lon: 121.474, lat: 31.23, major: true },
    { name: '广州', lon: 113.264, lat: 23.129, major: true },
    { name: '深圳', lon: 114.057, lat: 22.543, major: true },
    { name: '成都', lon: 104.066, lat: 30.572, major: true },
    { name: '重庆', lon: 106.551, lat: 29.563, major: true },
    { name: '武汉', lon: 114.305, lat: 30.593, major: true },
    { name: '西安', lon: 108.94, lat: 34.341, major: true },
    { name: '杭州', lon: 120.155, lat: 30.274 },
    { name: '南京', lon: 118.797, lat: 32.06 },
    { name: '天津', lon: 117.201, lat: 39.085 },
    { name: '沈阳', lon: 123.429, lat: 41.796 },
    { name: '哈尔滨', lon: 126.535, lat: 45.803 },
    { name: '郑州', lon: 113.625, lat: 34.746 },
    { name: '长沙', lon: 112.938, lat: 28.228 },
    { name: '昆明', lon: 102.833, lat: 24.88 },
    { name: '乌鲁木齐', lon: 87.617, lat: 43.793 },
    { name: '拉萨', lon: 91.14, lat: 29.645 },
    { name: '兰州', lon: 103.834, lat: 36.061 },
    { name: '青岛', lon: 120.383, lat: 36.067 },
    { name: '厦门', lon: 118.089, lat: 24.479 },
    { name: '香港', lon: 114.169, lat: 22.319 },
    { name: '澳门', lon: 113.543, lat: 22.199 },
    { name: '台北', lon: 121.565, lat: 25.033 },
  ];

  /** 覆盖碎片柱体生长动画时长（毫秒） */
  const ANALYSIS_GROW_MS = 550;

  const BASEMAP_IMAGERY = {
    satellite:
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    terrain:
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Shaded_Relief/MapServer/tile/{z}/{y}/{x}',
    street:
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
  };

  const containerRef = ref(null);
  const loading = ref(true);
  const error = ref('');
  const panelCollapsed = ref(false);
  /** 背景参考层默认关闭，避免旧版“省级面积演示”抢走业务专题语义 */
  const showCities = ref(false);
  const showProvinceLabels = ref(true);
  const showRoads = ref(false);
  const showColumns = ref(false);
  /** 有预检结果时默认聚焦结果，隐藏省份参考与背景要素 */
  const focusPreflight = ref(true);
  const hasAnalysisResult = computed(() =>
    Boolean(
      props.analysisOverlay?.features?.length ||
        props.analysisOverlay?.bufferFeatures?.length ||
        props.analysisOverlay?.conclusion
    )
  );
  const selected = ref(null);
  /** 点击分析柱体后展示的覆盖信息 */
  const pickedCoverage = ref(null);

  let viewer = null;
  let resizeObserver = null;
  let cesiumLoader = null;
  let cesium = null;
  let clickHandler = null;
  let baseLayer = null;
  let transportLayer = null;
  let provinceDataSource = null;
  let analysisDataSource = null;
  let analysisBufferDataSource = null;
  /** 专题图层数据源：key → { source, def } */
  const thematicSources = new Map();
  let thematicLoading = false;
  let cityEntities = [];
  let provinceLabelEntities = [];
  let columnEdgeEntities = [];
  let parcelEntities = [];
  let suggestionEntities = [];
  let analysisEdgeEntities = [];
  /** 分析碎片 entity id → 覆盖信息，点击柱体时读取 */
  let analysisInfoById = new Map();
  let analysisAnimationFrame = 0;
  let highlighted = null;
  let highlightedMaterial = null;

  /**
   * 按需加载 Cesium 运行时（脚本 + 样式）。
   * 资源由 scripts/copy-cesium.mjs 从 node_modules 复制到 public/cesium，
   * 只有进入地球模式才会请求，避免首屏加载 6MB 的 Cesium.js。
   */
  function loadCesium() {
    if (window.Cesium) return Promise.resolve(window.Cesium);
    if (cesiumLoader) return cesiumLoader;

    cesiumLoader = new Promise((resolve, reject) => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = '/cesium/Widgets/widgets.css';
      document.head.appendChild(link);

      const script = document.createElement('script');
      script.src = '/cesium/Cesium.js';
      script.async = true;
      script.onload = () => {
        if (window.Cesium) resolve(window.Cesium);
        else reject(new Error('Cesium 运行时加载失败'));
      };
      script.onerror = () => reject(new Error('Cesium 运行时加载失败'));
      document.body.appendChild(script);
    });

    return cesiumLoader;
  }

  /** 内核要素 → Cesium GeoJSON 数据源 */
  function toFeatureCollection(features) {
    return {
      type: 'FeatureCollection',
      features: features.map((feature) => ({
        type: 'Feature',
        id: feature.id,
        properties: feature.properties ?? {},
        geometry: feature.geometry,
      })),
    };
  }

  function formatArea(area) {
    if (!Number.isFinite(area)) return '';
    const km2 = area / 1e6;
    if (km2 >= 10000) return `${(km2 / 10000).toFixed(1)} 万 km²`;
    return `${Math.round(km2).toLocaleString()} km²`;
  }

  /** 读取 Entity 上 PropertyBag 里的值 */
  function readProperty(entity, key) {
    const value = entity?.properties?.[key];
    if (value == null) return undefined;
    return typeof value.getValue === 'function' ? value.getValue(cesium.JulianDate.now()) : value;
  }

  function findProvinceEntity(id) {
    if (id == null || !provinceDataSource) return null;
    return (
      provinceDataSource.entities.values.find(
        (entity) =>
          String(entity.id) === String(id) || String(readProperty(entity, 'gb')) === String(id)
      ) ?? null
    );
  }

  function clearHighlight() {
    if (highlighted?.polygon && highlightedMaterial) {
      highlighted.polygon.material = highlightedMaterial;
    }
    highlighted = null;
    highlightedMaterial = null;
  }

  function highlightEntity(entity) {
    if (!entity?.polygon || highlighted === entity) return;
    clearHighlight();
    highlighted = entity;
    highlightedMaterial = entity.polygon.material;
    entity.polygon.material = new cesium.ColorMaterialProperty(
      cesium.Color.fromCssColorString('#22d3ee').withAlpha(showColumns.value ? 0.85 : 0.24)
    );
  }

  function clearSelection() {
    selected.value = null;
    pickedCoverage.value = null;
    clearHighlight();
  }

  function applyBaseImagery() {
    if (!viewer || !cesium) return;
    if (baseLayer) {
      viewer.imageryLayers.remove(baseLayer, true);
      baseLayer = null;
    }
    const url = BASEMAP_IMAGERY[props.basemapId];
    if (!url) {
      // 浅色底图没有在线影像，用纯色球体表达
      viewer.scene.globe.baseColor = cesium.Color.fromCssColorString('#e8eef2');
      return;
    }
    viewer.scene.globe.baseColor = cesium.Color.fromCssColorString('#0b1220');
    baseLayer = viewer.imageryLayers.addImageryProvider(
      new cesium.UrlTemplateImageryProvider({
        url,
        maximumLevel: 18,
        credit: '底图 © Esri',
      })
    );
  }

  /** 省份作为浅色行政区参考底图，不再按面积分级设色 */
  function applyProvinceStyle() {
    if (!provinceDataSource || !cesium) return;
    clearHighlight();
    const columns = showColumns.value;

    provinceDataSource.entities.values.forEach((entity) => {
      if (!entity.polygon) return;
      const color = cesium.Color.fromCssColorString('#94a3b8');
      entity.polygon.material = new cesium.ColorMaterialProperty(
        color.withAlpha(columns ? 0.5 : 0.08)
      );
      entity.polygon.outline = !columns;
    });

    const target = findProvinceEntity(props.selectedId);
    if (target) {
      selected.value = {
        name: readProperty(target, 'name'),
        area: readProperty(target, 'area'),
      };
      highlightEntity(target);
    }
  }

  /** 专题图层基准色与描边色：与二维地图、图例、业务字典共用 */
  function thematicColorOf(key, category) {
    if (key === 'landuse') {
      return LAND_USE_CATEGORIES[category] ?? { color: '#94a3b8', strokeColor: '#64748b' };
    }
    if (key === 'farmland') return { color: '#F59E0B', strokeColor: '#B45309' };
    if (key === 'ecoRedline') return { color: '#DC2626', strokeColor: '#991B1B' };
    return { color: '#2563EB', strokeColor: '#1D4ED8' };
  }

  function thematicAlphaOf(key) {
    const opacity = Number.isFinite(props.opacity) ? props.opacity : 0.72;
    return key === 'landuse'
      ? Math.max(0.18, Math.min(0.78, opacity * 0.68))
      : Math.max(0.1, Math.min(0.5, opacity * 0.42));
  }

  /** 更新单个专题图层的材质透明度与分类颜色 */
  function applyThematicStyleFor(key) {
    const entry = thematicSources.get(key);
    if (!entry || !cesium) return;
    const alpha = thematicAlphaOf(key);
    entry.source.entities.values.forEach((entity) => {
      if (!entity.polygon) return;
      const category = readProperty(entity, 'category') || entry.def.name;
      const meta = thematicColorOf(key, category);
      entity.polygon.material = new cesium.ColorMaterialProperty(
        cesium.Color.fromCssColorString(meta.color).withAlpha(alpha)
      );
      entity.polygon.outline = true;
    });
  }

  /** 应用全部专题图层显隐（与二维右侧控制卡共享 layerVisibility；聚焦预检时隐藏专题参考） */
  function applyThematicVisibility() {
    const focus = hasAnalysisResult.value && focusPreflight.value;
    for (const [key, entry] of thematicSources.entries()) {
      entry.source.show = !focus && props.layerVisibility?.[key] !== false;
    }
  }

  /** 加载与二维同一套资源专题图层（现状地类、永久基本农田、生态保护红线、城镇开发边界） */
  async function loadThematicLayers() {
    if (!viewer || !cesium || !props.resourceData || thematicLoading) return;
    thematicLoading = true;
    try {
      const data = props.resourceData;
      const defs = [
        { key: 'landuse', name: '现状地类', features: data.landuse ?? [] },
        { key: 'farmland', name: '永久基本农田', features: data.farmland ?? [] },
        { key: 'ecoRedline', name: '生态保护红线', features: data.ecoRedline ?? [] },
        { key: 'urbanBoundary', name: '城镇开发边界', features: data.urbanBoundary ?? [] },
      ];
      for (const def of defs) {
        if (!def.features.length || thematicSources.has(def.key)) continue;
        const category = def.key === 'landuse' ? '耕地' : def.name;
        const meta = thematicColorOf(def.key, category);
        const source = await cesium.GeoJsonDataSource.load(toFeatureCollection(def.features), {
          clampToGround: true,
          stroke: cesium.Color.fromCssColorString(meta.strokeColor),
          fill: cesium.Color.fromCssColorString(meta.color).withAlpha(thematicAlphaOf(def.key)),
          strokeWidth: def.key === 'landuse' ? 1.2 : 1.8,
        });
        if (!viewer) return;
        viewer.dataSources.add(source);
        thematicSources.set(def.key, { source, def });
        applyThematicStyleFor(def.key);
      }
      applyThematicVisibility();
    } finally {
      thematicLoading = false;
    }
  }

  function applyThematicStyles() {
    for (const key of thematicSources.keys()) applyThematicStyleFor(key);
  }

  function scoreText(score) {
    if (!score) return '';
    const value = Number(score.score);
    return `${Number.isFinite(value) ? value.toFixed(1) : score.score} 分 · ${score.gradeLabel}（${score.templateName}）`;
  }

  function isLayerVisible(key) {
    return props.layerVisibility?.[key] !== false;
  }

  function onToggleLayer(key, checked) {
    emit('toggle-layer', { key, checked });
  }

  function onOpacityInput(event) {
    emit('opacity-change', Number(event.target.value));
  }

  function onBasemapSelect(event) {
    emit('basemap-change', event.target.value);
  }

  function removeColumnEdges() {
    if (viewer && cesium) {
      columnEdgeEntities.forEach((entity) => viewer.entities.remove(entity));
    }
    columnEdgeEntities = [];
  }

  /**
   * 用折线在柱体顶面勾出清晰的省界
   * Cesium 的 polygon 轮廓在拉伸几何上会断线，改用屏幕空间折线宽度稳定且连续
   */
  function addColumnEdges(maxArea) {
    if (!viewer || !cesium) return;
    const material = new cesium.ColorMaterialProperty(
      cesium.Color.fromCssColorString('#064e3b').withAlpha(0.95)
    );

    props.features.forEach((feature) => {
      const height = columnHeightForArea(
        feature.properties?.area ?? 0,
        maxArea,
        MAX_COLUMN_HEIGHT
      );
      if (height <= 0) return;

      const geometry = feature.geometry;
      const polygons =
        geometry?.type === 'Polygon'
          ? [geometry.coordinates]
          : geometry?.type === 'MultiPolygon'
            ? geometry.coordinates
            : [];

      polygons.forEach((polygon) => {
        const ring = polygon?.[0];
        if (!ring?.length) return;
        // 稍微抬高一点避开顶面深度冲突
        const positions = ring.map(([lon, lat]) =>
          cesium.Cartesian3.fromDegrees(lon, lat, height + 100)
        );
        columnEdgeEntities.push(
          viewer.entities.add({
            properties: { kind: 'column-edge' },
            polyline: {
              positions,
              width: 2,
              material,
              arcType: cesium.ArcType.NONE,
            },
          })
        );
      });
    });
  }

  /** 按面积把省份面拉伸成 3D 柱体；关闭时移除拉伸恢复平面 */
  function applyColumnExtrusion() {
    if (!provinceDataSource || !cesium) return;
    const areas = props.features.map((feature) => feature.properties?.area ?? 0);
    const maxArea = Math.max(...areas, 0);
    removeColumnEdges();

    provinceDataSource.entities.values.forEach((entity) => {
      if (!entity.polygon) return;
      if (!showColumns.value) {
        entity.polygon.extrudedHeight = undefined;
        return;
      }
      const area = readProperty(entity, 'area') ?? 0;
      const height = columnHeightForArea(area, maxArea, MAX_COLUMN_HEIGHT);
      entity.polygon.extrudedHeight = height > 0 ? height : undefined;
    });

    if (showColumns.value) addColumnEdges(maxArea);
  }

  function applySelectionFromParent() {
    if (!viewer || !cesium) return;
    clearHighlight();
    const target = findProvinceEntity(props.selectedId);
    if (!target) return;
    selected.value = {
      name: readProperty(target, 'name'),
      area: readProperty(target, 'area'),
    };
    highlightEntity(target);
  }

  function flyToSelected() {
    if (!viewer || !cesium) return;
    const target = findProvinceEntity(props.selectedId);
    if (!target) return;
    viewer.flyTo(target, {
      duration: 1.2,
      offset: new cesium.HeadingPitchRange(0, cesium.Math.toRadians(-55), 2500000),
    });
  }

  /** 取多边形数组（含 MultiPolygon） */
  function polygonsOfGeometry(geometry) {
    if (geometry?.type === 'Polygon') return [geometry.coordinates];
    if (geometry?.type === 'MultiPolygon') return geometry.coordinates;
    return [];
  }

  /** 取多边形外环（含 MultiPolygon） */
  function exteriorRings(geometry) {
    return polygonsOfGeometry(geometry)
      .map((polygon) => polygon?.[0])
      .filter((ring) => ring?.length);
  }

  function centroidOfGeometry(geometry) {
    const rings =
      geometry?.type === 'Polygon'
        ? geometry.coordinates
        : geometry?.type === 'MultiPolygon'
          ? geometry.coordinates.flat()
          : [];
    const ring = rings.reduce((largest, item) => (item.length > largest.length ? item : largest), rings[0] ?? []);
    if (!ring.length) return null;
    let lon = 0;
    let lat = 0;
    for (const point of ring) {
      lon += point[0];
      lat += point[1];
    }
    return [lon / ring.length, lat / ring.length];
  }

  function addProvinceLabels() {
    provinceLabelEntities = props.features
      .map((feature) => {
        const center = centroidOfGeometry(feature.geometry);
        if (!center) return null;
        const entity = viewer.entities.add({
          position: cesium.Cartesian3.fromDegrees(center[0], center[1]),
          properties: { name: feature.properties?.name ?? '' },
          label: {
            text: feature.properties?.name ?? '',
            font: '600 14px "Microsoft YaHei", sans-serif',
            fillColor: cesium.Color.fromCssColorString('#f8fafc'),
            outlineColor: cesium.Color.fromCssColorString('#0f172a'),
            outlineWidth: 3,
            style: cesium.LabelStyle.FILL_AND_OUTLINE,
            distanceDisplayCondition: new cesium.DistanceDisplayCondition(0, 8000000),
          },
        });
        entity.show = showProvinceLabels.value;
        return entity;
      })
      .filter(Boolean);
  }

  function addCities() {
    cityEntities = CITIES.map((city) => {
      const label = {
        text: city.name,
        font: city.major
          ? '600 14px "Microsoft YaHei", sans-serif'
          : '13px "Microsoft YaHei", sans-serif',
        fillColor: cesium.Color.WHITE,
        outlineColor: cesium.Color.fromCssColorString('#0f172a'),
        outlineWidth: 3,
        style: cesium.LabelStyle.FILL_AND_OUTLINE,
        pixelOffset: new cesium.Cartesian2(0, -14),
        verticalOrigin: cesium.VerticalOrigin.BOTTOM,
      };
      if (!city.major) {
        label.distanceDisplayCondition = new cesium.DistanceDisplayCondition(0, 6000000);
      }

      const entity = viewer.entities.add({
        name: city.name,
        position: cesium.Cartesian3.fromDegrees(city.lon, city.lat),
        properties: { name: city.name, kind: 'city' },
        point: {
          pixelSize: city.major ? 7 : 5,
          color: cesium.Color.fromCssColorString(city.major ? '#22d3ee' : '#f8fafc'),
          outlineColor: cesium.Color.fromCssColorString('#0f172a'),
          outlineWidth: 1,
          heightReference: cesium.HeightReference.CLAMP_TO_GROUND,
        },
        label,
      });
      entity.show = showCities.value;
      return entity;
    });
  }

  function bindClick() {
    clickHandler = new cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
    clickHandler.setInputAction((movement) => {
      const picked = viewer.scene.pick(movement.position);
      const entity = picked?.id;
      const kind = readProperty(entity, 'kind');
      // 点在建议边界、柱体顶边、分析标签等辅助要素上不应清空当前选中
      if (
        entity &&
        (kind === 'suggestion' ||
          kind === 'column-edge' ||
          kind === 'analysis-edge' ||
          kind === 'analysis-label')
      ) {
        return;
      }
      // 点击分析覆盖柱体：显示该碎片的省份、覆盖面积与占比
      if (entity && analysisInfoById.has(String(entity.id))) {
        pickedCoverage.value = analysisInfoById.get(String(entity.id));
        return;
      }
      pickedCoverage.value = null;
      const name = readProperty(entity, 'name');
      if (!entity || !name) {
        clearSelection();
        return;
      }

      // 点击示例地块：与二维保持一致，选中为当前拟用地范围
      const parcelId = readProperty(entity, 'parcelId');
      if (parcelId) {
        emit('select-parcel', { id: parcelId, name });
        return;
      }

      const id = readProperty(entity, 'gb');
      const area = readProperty(entity, 'area');
      selected.value = { name, area };
      highlightEntity(entity);
      if (id != null) emit('select', { id, name, area });
    }, cesium.ScreenSpaceEventType.LEFT_CLICK);
  }

  function clearAnalysisEdges() {
    if (viewer && cesium) {
      analysisEdgeEntities.forEach((entity) => viewer.entities.remove(entity));
    }
    analysisEdgeEntities = [];
  }

  function cancelAnalysisAnimation() {
    if (analysisAnimationFrame) {
      cancelAnimationFrame(analysisAnimationFrame);
      analysisAnimationFrame = 0;
    }
  }

  /** 柱体/缓冲体从地面平滑长到目标高度；顶边与标签在生长完成后显示 */
  function animateAnalysisGrowth(targets, revealEntities = []) {
    cancelAnalysisAnimation();
    const revealAll = () => {
      revealEntities.forEach((entity) => {
        entity.show = true;
      });
    };
    if (!targets.length) {
      revealAll();
      return;
    }

    const startedAt = performance.now();
    const step = (now) => {
      if (!viewer || !cesium) {
        analysisAnimationFrame = 0;
        return;
      }
      const progress = Math.min(1, (now - startedAt) / ANALYSIS_GROW_MS);
      const ease = easeOutCubic(progress);
      targets.forEach(({ polygon, height }) => {
        polygon.extrudedHeight = Math.max(1, height * ease);
      });
      if (progress < 1) {
        analysisAnimationFrame = requestAnimationFrame(step);
      } else {
        analysisAnimationFrame = 0;
        targets.forEach(({ polygon, height }) => {
          polygon.extrudedHeight = height;
        });
        revealAll();
      }
    };

    targets.forEach(({ polygon }) => {
      polygon.extrudedHeight = 1;
    });
    analysisAnimationFrame = requestAnimationFrame(step);
  }

  /** 根据是否聚焦预检结果，控制背景省份/城市/路网与专题参考层的显示 */
  function applyFocusMode() {
    if (!viewer || !cesium) return;
    const focus = hasAnalysisResult.value && focusPreflight.value;
    const showBaseExtras = !focus;

    if (provinceDataSource) provinceDataSource.show = showBaseExtras;
    if (transportLayer) transportLayer.show = showBaseExtras && showRoads.value;
    cityEntities.forEach((entity) => {
      entity.show = showBaseExtras && showCities.value;
    });
    provinceLabelEntities.forEach((entity) => {
      entity.show = showBaseExtras && showProvinceLabels.value;
    });
    columnEdgeEntities.forEach((entity) => {
      entity.show = showBaseExtras;
    });
    applyThematicVisibility();
  }

  function clearParcelOutline() {
    if (viewer && cesium) {
      parcelEntities.forEach((entity) => viewer.entities.remove(entity));
    }
    parcelEntities = [];
  }

  /**
   * 在地球上绘制示例地块与当前拟用地范围：
   * 与二维同一套示例数据，当前拟用地高亮青色，其余示例地块以浅色虚线轻度展示，可点击切换。
   */
  function applyParcelOutline() {
    if (!viewer || !cesium) return;
    clearParcelOutline();

    const items = new Map();
    for (const feature of props.resourceData?.parcels ?? []) {
      if (!feature?.geometry) continue;
      items.set(feature.id, {
        id: feature.id,
        name: feature.properties?.name ?? '示例地块',
        geometry: feature.geometry,
      });
    }
    if (props.parcel?.geometry) {
      items.set(props.parcel.id, {
        id: props.parcel.id,
        name: props.parcel.name ?? items.get(props.parcel.id)?.name ?? '拟用地范围',
        geometry: props.parcel.geometry,
      });
    }
    if (!items.size) return;

    const selectedId = props.parcel?.id ?? null;
    const selectedStroke = new cesium.ColorMaterialProperty(
      cesium.Color.fromCssColorString('#22d3ee').withAlpha(0.95)
    );
    const selectedFill = new cesium.ColorMaterialProperty(
      cesium.Color.fromCssColorString('#22d3ee').withAlpha(0.18)
    );
    const idleStroke = new cesium.PolylineDashMaterialProperty({
      color: cesium.Color.fromCssColorString('#f8fafc').withAlpha(0.85),
      dashLength: 14,
    });
    const idleFill = new cesium.ColorMaterialProperty(
      cesium.Color.fromCssColorString('#f8fafc').withAlpha(0.08)
    );

    items.forEach((item) => {
      const isSelected = selectedId != null && String(item.id) === String(selectedId);
      const properties = { kind: 'parcel', parcelId: item.id, name: item.name };

      exteriorRings(item.geometry).forEach((ring) => {
        parcelEntities.push(
          viewer.entities.add({
            properties,
            polyline: {
              positions: ring.map(([lon, lat]) =>
                cesium.Cartesian3.fromDegrees(lon, lat, isSelected ? 320 : 240)
              ),
              width: isSelected ? 3.2 : 2,
              material: isSelected ? selectedStroke : idleStroke,
              arcType: cesium.ArcType.NONE,
            },
          })
        );
      });

      polygonsOfGeometry(item.geometry).forEach((polygon) => {
        const outer = polygon?.[0];
        if (!outer?.length) return;
        const holes = polygon.slice(1).filter((ring) => ring?.length);
        parcelEntities.push(
          viewer.entities.add({
            properties,
            polygon: {
              hierarchy: new cesium.PolygonHierarchy(
                outer.map(([lon, lat]) => cesium.Cartesian3.fromDegrees(lon, lat)),
                holes.map(
                  (ring) =>
                    new cesium.PolygonHierarchy(
                      ring.map(([lon, lat]) => cesium.Cartesian3.fromDegrees(lon, lat))
                    )
                )
              ),
              material: isSelected ? selectedFill : idleFill,
              outline: false,
            },
          })
        );
      });
    });
  }

  function clearSuggestionEntities() {
    if (viewer && cesium) {
      suggestionEntities.forEach((entity) => viewer.entities.remove(entity));
    }
    suggestionEntities = [];
  }

  /** 在地球上绘制避让建议范围：绿色边界与半透明填充，与二维建议图层一致 */
  function applySuggestionOutline() {
    if (!viewer || !cesium) return;
    clearSuggestionEntities();
    const geometry = props.suggestion?.parcelGeometry ?? props.suggestion?.geometry;
    if (!geometry) return;

    const strokeMaterial = new cesium.ColorMaterialProperty(
      cesium.Color.fromCssColorString('#10b981').withAlpha(0.95)
    );
    const fillMaterial = new cesium.ColorMaterialProperty(
      cesium.Color.fromCssColorString('#10b981').withAlpha(0.22)
    );

    exteriorRings(geometry).forEach((ring) => {
      suggestionEntities.push(
        viewer.entities.add({
          properties: { kind: 'suggestion' },
          polyline: {
            positions: ring.map(([lon, lat]) => cesium.Cartesian3.fromDegrees(lon, lat, 420)),
            width: 3,
            material: strokeMaterial,
            arcType: cesium.ArcType.NONE,
          },
        })
      );
    });

    polygonsOfGeometry(geometry).forEach((polygon) => {
      const outer = polygon?.[0];
      if (!outer?.length) return;
      const holes = polygon.slice(1).filter((ring) => ring?.length);
      suggestionEntities.push(
        viewer.entities.add({
          properties: { kind: 'suggestion' },
          polygon: {
            hierarchy: new cesium.PolygonHierarchy(
              outer.map(([lon, lat]) => cesium.Cartesian3.fromDegrees(lon, lat)),
              holes.map(
                (ring) =>
                  new cesium.PolygonHierarchy(
                    ring.map(([lon, lat]) => cesium.Cartesian3.fromDegrees(lon, lat))
                  )
              )
            ),
            material: fillMaterial,
            outline: false,
          },
        })
      );
    });
  }

  function flyToParcel() {
    if (!viewer || !cesium || !props.parcel?.geometry) return;
    const center = centroidOfGeometry(props.parcel.geometry);
    if (!center) return;
    viewer.camera.flyTo({
      destination: cesium.Cartesian3.fromDegrees(center[0], center[1], 600000),
      orientation: {
        heading: 0,
        pitch: cesium.Math.toRadians(-65),
        roll: 0,
      },
      duration: 1.2,
    });
  }

  /** 预检结果的 3D 表达：外扩范围半透明体，占压图斑按类型着色并拉伸，带顶部标签与生长动画 */
  async function applyAnalysisOverlay() {
    if (!viewer || !cesium) return;
    cancelAnalysisAnimation();
    if (analysisDataSource) {
      viewer.dataSources.remove(analysisDataSource, true);
      analysisDataSource = null;
    }
    if (analysisBufferDataSource) {
      viewer.dataSources.remove(analysisBufferDataSource, true);
      analysisBufferDataSource = null;
    }
    clearAnalysisEdges();
    analysisInfoById = new Map();
    pickedCoverage.value = null;

    const collection = props.analysisOverlay;
    const overlayFeatures = collection?.features ?? collection?.overlayFeatures ?? [];
    const bufferFeatures = collection?.bufferFeatures ?? [];
    if (!overlayFeatures.length && !bufferFeatures.length) {
      applyFocusMode();
      // 方案 B 等未触发占压的情形：仍然定位到拟用地范围并高亮边界
      if (collection?.conclusion && props.parcel?.geometry) flyToParcel();
      return;
    }

    const growthTargets = [];
    const revealEntities = [];
    let flyTarget = null;

    /** 顶边/标签等辅助要素先隐藏，等柱体生长完成后再显示 */
    const addRevealEntity = (options) => {
      const entity = viewer.entities.add(options);
      entity.show = false;
      analysisEdgeEntities.push(entity);
      revealEntities.push(entity);
      return entity;
    };

    if (bufferFeatures.length) {
      const bufferSource = await cesium.GeoJsonDataSource.load(
        { type: 'FeatureCollection', features: bufferFeatures },
        {
          stroke: cesium.Color.fromCssColorString('#f59e0b'),
          fill: cesium.Color.fromCssColorString('#f59e0b').withAlpha(0.12),
          strokeWidth: 1.5,
        }
      );
      if (!viewer) return;
      analysisBufferDataSource = bufferSource;
      viewer.dataSources.add(bufferSource);

      const bufferColor = cesium.Color.fromCssColorString('#f59e0b');
      const bufferHeightById = new Map();
      bufferSource.entities.values.forEach((entity) => {
        if (!entity.polygon) return;
        const height = bufferHeightForDistance(readProperty(entity, 'bufferDistance'));
        bufferHeightById.set(String(entity.id), height);
        entity.polygon.outline = false;
        entity.polygon.material = new cesium.ColorMaterialProperty(bufferColor.withAlpha(0.12));
        growthTargets.push({ polygon: entity.polygon, height });
      });

      // 缓冲体顶边描边
      const bufferEdgeMaterial = new cesium.ColorMaterialProperty(
        cesium.Color.fromCssColorString('#fbbf24').withAlpha(0.95)
      );
      bufferFeatures.forEach((feature, index) => {
        const id = String(feature.id ?? index);
        const height =
          bufferHeightById.get(id) ?? bufferHeightForDistance(feature.properties?.bufferDistance);
        exteriorRings(feature.geometry).forEach((ring) => {
          addRevealEntity({
            properties: { kind: 'analysis-edge' },
            polyline: {
              positions: ring.map(([lon, lat]) =>
                cesium.Cartesian3.fromDegrees(lon, lat, height + 100)
              ),
              width: 2,
              material: bufferEdgeMaterial,
              arcType: cesium.ArcType.NONE,
            },
          });
        });
      });

      flyTarget = bufferSource;
    }

    if (overlayFeatures.length) {
      const overlaySource = await cesium.GeoJsonDataSource.load(
        { type: 'FeatureCollection', features: overlayFeatures },
        {
          stroke: cesium.Color.fromCssColorString('#f97316'),
          fill: cesium.Color.fromCssColorString('#f97316').withAlpha(0.42),
          strokeWidth: 2,
        }
      );
      if (!viewer) return;
      analysisDataSource = overlaySource;
      viewer.dataSources.add(overlaySource);

      const { entries, topIds } = buildPreflightEntries(overlayFeatures);
      const entryById = new Map(entries.map((entry) => [entry.id, entry]));
      const featureById = new Map(
        overlayFeatures.map((feature, index) => [String(feature.id ?? index), feature])
      );

      overlaySource.entities.values.forEach((entity) => {
        if (!entity.polygon) return;
        const entry = entryById.get(String(entity.id));
        if (!entry) return;
        entity.polygon.outline = false;
        entity.polygon.material = new cesium.ColorMaterialProperty(
          cesium.Color.fromCssColorString(entry.color).withAlpha(0.86)
        );
        growthTargets.push({ polygon: entity.polygon, height: entry.height });
        analysisInfoById.set(String(entity.id), {
          name: entry.name,
          areaText: entry.areaText,
          percent: entry.percent,
        });
      });

      // 碎片顶边折线 + 面积前 N 的顶部标签
      const edgeMaterial = new cesium.ColorMaterialProperty(
        cesium.Color.fromCssColorString('#111827').withAlpha(0.85)
      );
      entries.forEach((entry) => {
        const feature = featureById.get(entry.id);
        if (!feature) return;

        exteriorRings(feature.geometry).forEach((ring) => {
          addRevealEntity({
            properties: { kind: 'analysis-edge' },
            polyline: {
              positions: ring.map(([lon, lat]) =>
                cesium.Cartesian3.fromDegrees(lon, lat, entry.height + 100)
              ),
              width: 1.8,
              material: edgeMaterial,
              arcType: cesium.ArcType.NONE,
            },
          });
        });

        if (!topIds.has(entry.id)) return;
        const center = centroidOfGeometry(feature.geometry);
        if (!center) return;
        addRevealEntity({
          properties: { kind: 'analysis-label' },
          position: cesium.Cartesian3.fromDegrees(center[0], center[1], entry.height + 5000),
          label: {
            text: entry.label,
            font: '600 14px "Microsoft YaHei", sans-serif',
            fillColor: cesium.Color.WHITE,
            outlineColor: cesium.Color.fromCssColorString('#0f172a'),
            outlineWidth: 3,
            style: cesium.LabelStyle.FILL_AND_OUTLINE,
            pixelOffset: new cesium.Cartesian2(0, -10),
            verticalOrigin: cesium.VerticalOrigin.BOTTOM,
            distanceDisplayCondition: new cesium.DistanceDisplayCondition(0, 6000000),
          },
        });
      });

      flyTarget = overlaySource;
    }

    animateAnalysisGrowth(growthTargets, revealEntities);
    applyFocusMode();
    if (flyTarget) viewer.flyTo(flyTarget, { duration: 1.2 });
    else if (props.parcel?.geometry) flyToParcel();
  }

  async function mountGlobe() {
    cesium = await loadCesium();

    viewer = new cesium.Viewer(containerRef.value, {
      // 不使用 Cesium ion；底图由 applyBaseImagery 根据二维地图的选择注入
      animation: false,
      timeline: false,
      baseLayerPicker: false,
      geocoder: false,
      homeButton: false,
      sceneModePicker: false,
      navigationHelpButton: false,
      fullscreenButton: false,
      infoBox: false,
      selectionIndicator: false,
      // Cesium 默认按 CSS 像素渲染，会忽略 window.devicePixelRatio；
      // 高分屏/系统缩放场景下会导致文字与折线发虚，这里改为按设备像素比渲染
      useBrowserRecommendedResolution: false,
    });
    // 最高按 2 倍像素比渲染，兼顾清晰度与高倍屏性能
    const deviceRatio = window.devicePixelRatio || 1;
    viewer.resolutionScale = Math.min(1, 2 / deviceRatio);
    onVisibilityChange();

    applyBaseImagery();
    viewer.camera.setView({
      destination: cesium.Cartesian3.fromDegrees(104, 30, 12000000),
      orientation: { heading: 0, pitch: cesium.Math.toRadians(-84), roll: 0 },
    });

    // 路网注记：透明瓦片，放大后显示道路/铁路
    transportLayer = viewer.imageryLayers.addImageryProvider(
      new cesium.UrlTemplateImageryProvider({
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}',
        maximumLevel: 18,
        credit: '路网 © Esri',
      })
    );
    transportLayer.show = showRoads.value;

    addCities();
    bindClick();

    if (props.features.length) {
      // 省级面只作为浅色行政区参考，业务专题由 thematicSources 表达
      provinceDataSource = await cesium.GeoJsonDataSource.load(
        toFeatureCollection(props.features),
        {
          stroke: cesium.Color.fromCssColorString('#64748b'),
          fill: cesium.Color.fromCssColorString('#94a3b8').withAlpha(0.08),
          strokeWidth: 1.4,
        }
      );
      if (!viewer) return;
      viewer.dataSources.add(provinceDataSource);
      applyProvinceStyle();
      applyColumnExtrusion();
      addProvinceLabels();
    }

    await loadThematicLayers();
    applyParcelOutline();
    applySuggestionOutline();

    if (hasAnalysisResult.value) {
      await applyAnalysisOverlay();
    } else {
      applyFocusMode();
      applySelectionFromParent();
      if (props.parcel?.geometry) flyToParcel();
      else if (props.selectedId != null) flyToSelected();
    }
  }

  watch(showCities, () => applyFocusMode());

  watch(showProvinceLabels, () => applyFocusMode());

  watch(showRoads, () => applyFocusMode());

  watch(showColumns, () => {
    applyProvinceStyle();
    applyColumnExtrusion();
    applyFocusMode();
  });

  watch(focusPreflight, () => applyFocusMode());

  watch(
    () => props.basemapId,
    () => applyBaseImagery()
  );

  watch(
    () => [props.opacity, props.selectedId],
    () => {
      applyProvinceStyle();
      applyThematicStyles();
    }
  );

  watch(
    () => props.resourceData,
    async () => {
      for (const entry of thematicSources.values()) {
        if (viewer) viewer.dataSources.remove(entry.source, true);
      }
      thematicSources.clear();
      await loadThematicLayers();
      applyParcelOutline();
    }
  );

  watch(
    () => props.layerVisibility,
    () => applyThematicVisibility(),
    { deep: true }
  );

  // 只关注占压/外扩图斑引用变化：切换权重模板导致分数变化时不重放 3D 生长动画
  watch(
    () => props.analysisOverlay?.features,
    async () => {
      await applyAnalysisOverlay();
      applyFocusMode();
    }
  );

  watch(
    () => props.suggestion,
    () => applySuggestionOutline()
  );

  watch(
    () => props.parcel,
    () => {
      applyParcelOutline();
      if (!props.analysisOverlay?.features?.length && !props.suggestion?.parcelGeometry) {
        flyToParcel();
      }
    }
  );

  /** 切到后台标签页时暂停 Cesium 渲染循环，回到前台恢复 */
  function onVisibilityChange() {
    if (!viewer) return;
    viewer.useDefaultRenderLoop = document.visibilityState !== 'hidden';
  }

  onMounted(() => {
    document.addEventListener('visibilitychange', onVisibilityChange);
    mountGlobe()
      .catch((err) => {
        error.value = err?.message || '地球加载失败';
      })
      .finally(() => {
        loading.value = false;
      });

    if (typeof ResizeObserver === 'function' && containerRef.value) {
      resizeObserver = new ResizeObserver(() => viewer?.resize());
      resizeObserver.observe(containerRef.value);
    }
  });

  onBeforeUnmount(() => {
    document.removeEventListener('visibilitychange', onVisibilityChange);
    resizeObserver?.disconnect();
    resizeObserver = null;

    if (clickHandler) {
      clickHandler.destroy();
      clickHandler = null;
    }

    cancelAnalysisAnimation();
    cityEntities = [];
    provinceLabelEntities = [];
    columnEdgeEntities = [];
    parcelEntities = [];
    suggestionEntities = [];
    analysisEdgeEntities = [];
    thematicSources.clear();
    analysisInfoById = new Map();
    baseLayer = null;
    transportLayer = null;
    provinceDataSource = null;
    analysisDataSource = null;
    analysisBufferDataSource = null;
    highlighted = null;
    highlightedMaterial = null;

    if (viewer) {
      viewer.destroy();
      viewer = null;
    }
    cesium = null;
  });
</script>

<style scoped>
  .globe-view {
    position: absolute;
    inset: 0;
    z-index: 5;
    overflow: hidden;
    background: #050b14;
  }

  .globe-view__canvas {
    position: absolute;
    inset: 0;
  }

  .globe-view__loading {
    position: absolute;
    inset: 0;
    z-index: 3;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    background: rgba(5, 11, 20, 0.78);
    font-size: 13px;
    color: #e2e8f0;
  }

  .globe-view__spinner {
    width: 16px;
    height: 16px;
    border: 2px solid rgba(125, 211, 252, 0.3);
    border-top-color: #7dd3fc;
    border-radius: 50%;
    animation: globe-spin 0.8s linear infinite;
  }

  @keyframes globe-spin {
    to {
      transform: rotate(360deg);
    }
  }

  .globe-view :deep(.cesium-viewer),
  .globe-view :deep(.cesium-viewer-cesiumWidgetContainer),
  .globe-view :deep(.cesium-widget),
  .globe-view :deep(.cesium-widget canvas) {
    width: 100%;
    height: 100%;
  }

  .globe-view :deep(.cesium-viewer-bottom) {
    font-size: 10px;
    opacity: 0.7;
  }

  .globe-view__panel {
    position: absolute;
    top: 16px;
    left: 16px;
    z-index: 2;
    display: flex;
    flex-direction: column;
    width: 248px;
    max-height: calc(100vh - 108px);
    overflow: hidden;
    border: 1px solid rgba(110, 165, 235, 0.24);
    border-radius: 14px;
    background: rgba(10, 18, 32, 0.86);
    box-shadow: 0 16px 40px rgba(2, 8, 20, 0.45);
    color: #e2e8f0;
    backdrop-filter: blur(10px);
  }

  .globe-view__panel-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px;
    padding: 12px 14px 10px;
    border-bottom: 1px solid rgba(148, 163, 184, 0.16);
  }

  .globe-view__kicker {
    margin: 0 0 2px;
    font-size: 9.5px;
    font-weight: 600;
    letter-spacing: 0.08em;
    color: #5eead4;
  }

  .globe-view__title {
    margin: 0;
    font-size: 15px;
    font-weight: 700;
    color: #f8fafc;
  }

  .globe-view__collapse {
    flex: 0 0 auto;
    padding: 3px 8px;
    border: 1px solid rgba(148, 163, 184, 0.28);
    border-radius: 7px;
    background: rgba(30, 41, 59, 0.6);
    font-size: 10.5px;
    color: #cbd5e1;
    cursor: pointer;
  }

  .globe-view__collapse:hover {
    background: rgba(51, 65, 85, 0.8);
    color: #f8fafc;
  }

  .globe-view__panel-body {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px 14px 14px;
    overflow-y: auto;
    scrollbar-width: thin;
  }

  .globe-view__actions {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
  }

  .globe-view__demo-btn,
  .globe-view__guide-btn,
  .globe-view__primary-btn {
    padding: 6px 8px;
    border-radius: 8px;
    font-size: 11.5px;
    font-weight: 600;
    cursor: pointer;
    transition: background-color 0.15s ease, border-color 0.15s ease;
  }

  .globe-view__demo-btn {
    border: 1px solid rgba(148, 163, 184, 0.3);
    background: rgba(30, 41, 59, 0.72);
    color: #e2e8f0;
  }

  .globe-view__demo-btn:hover {
    background: rgba(51, 65, 85, 0.9);
  }

  .globe-view__guide-btn {
    border: 1px solid rgba(125, 211, 252, 0.4);
    background: rgba(14, 116, 144, 0.35);
    color: #bae6fd;
  }

  .globe-view__guide-btn:hover {
    background: rgba(14, 116, 144, 0.55);
  }

  .globe-view__primary-btn {
    border: 1px solid #0d9488;
    background: #0f766e;
    color: #ffffff;
  }

  .globe-view__primary-btn:hover {
    background: #115e59;
  }

  .globe-view__parcel {
    margin: 0;
    padding: 6px 9px;
    border: 1px solid rgba(34, 211, 238, 0.24);
    border-radius: 8px;
    background: rgba(8, 51, 68, 0.45);
    font-size: 11.5px;
    font-weight: 600;
    color: #a5f3fc;
  }

  .globe-view__field {
    display: flex;
    flex-direction: column;
    gap: 5px;
  }

  .globe-view__label {
    font-size: 10.5px;
    font-weight: 600;
    letter-spacing: 0.04em;
    color: #94a3b8;
  }

  .globe-view__select {
    width: 100%;
    padding: 5px 8px;
    border: 1px solid rgba(148, 163, 184, 0.3);
    border-radius: 8px;
    background: rgba(15, 23, 42, 0.9);
    font-size: 11.5px;
    color: #e2e8f0;
    outline: none;
  }

  .globe-view__layers {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 4px 8px;
  }

  .globe-view__check {
    display: flex;
    align-items: center;
    gap: 5px;
    font-size: 11.5px;
    color: #cbd5e1;
    cursor: pointer;
  }

  .globe-view__check input {
    margin: 0;
    accent-color: #14b8a6;
  }

  .globe-view__range {
    width: 100%;
    accent-color: #14b8a6;
    cursor: pointer;
  }

  .globe-view__note {
    margin: 0;
    padding: 7px 9px;
    border-radius: 8px;
    background: rgba(15, 23, 42, 0.6);
    font-size: 10.5px;
    line-height: 16px;
    color: #94a3b8;
  }

  .globe-view__more {
    padding: 6px 9px;
    border: 1px solid rgba(148, 163, 184, 0.18);
    border-radius: 8px;
    background: rgba(15, 23, 42, 0.45);
  }

  .globe-view__more summary {
    font-size: 11px;
    font-weight: 600;
    color: #cbd5e1;
    cursor: pointer;
    list-style: none;
  }

  .globe-view__more summary::before {
    content: '▸ ';
    color: #64748b;
  }

  .globe-view__more[open] summary::before {
    content: '▾ ';
  }

  .globe-view__more summary::-webkit-details-marker {
    display: none;
  }

  .globe-view__more .globe-view__check {
    margin-top: 6px;
  }

  .globe-view__result,
  .globe-view__suggestion {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 8px 10px;
    border-radius: 9px;
  }

  .globe-view__result {
    border: 1px solid rgba(251, 146, 60, 0.32);
    background: rgba(124, 45, 18, 0.28);
  }

  .globe-view__suggestion {
    border: 1px solid rgba(16, 185, 129, 0.34);
    background: rgba(6, 78, 59, 0.3);
  }

  .globe-view__suggestion-title {
    margin: 0;
    font-size: 11.5px;
    font-weight: 700;
    color: #6ee7b7;
  }

  .globe-view__coverage {
    margin: 0;
    font-size: 11.5px;
    font-weight: 600;
    line-height: 17px;
    color: #fed7aa;
  }

  .globe-view__suggestion .globe-view__coverage {
    color: #a7f3d0;
  }

  .globe-view__compare {
    margin: 0;
    padding: 7px 9px;
    border-radius: 8px;
    background: rgba(15, 23, 42, 0.62);
    font-size: 11px;
    line-height: 16px;
    color: #cbd5e1;
  }

  .globe-view__tip {
    margin: 0;
    font-size: 10.5px;
    line-height: 16px;
    color: #94a3b8;
  }

  .globe-view__selected {
    margin: 0;
    padding-top: 8px;
    border-top: 1px solid rgba(148, 163, 184, 0.2);
    font-size: 11.5px;
    color: #f8fafc;
  }

  .globe-view__hint {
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

  .globe-view__error {
    position: absolute;
    top: 50%;
    left: 50%;
    z-index: 2;
    transform: translate(-50%, -50%);
    margin: 0;
    padding: 8px 12px;
    border-radius: 8px;
    background: rgba(127, 29, 29, 0.85);
    font-size: 12px;
    color: #fee2e2;
  }

  @media (max-width: 640px) {
    .globe-view__panel {
      top: 8px;
      left: 8px;
      width: min(228px, calc(100vw - 16px));
      max-height: calc(100vh - 118px);
    }

    .globe-view__panel-head {
      padding: 9px 10px 8px;
    }

    .globe-view__panel-body {
      gap: 8px;
      padding: 9px 10px 11px;
    }

    .globe-view__hint {
      bottom: 68px;
    }
  }
</style>
