<template>
  <div class="globe-view">
    <div ref="containerRef" class="globe-view__canvas"></div>

    <div v-if="loading" class="globe-view__loading" role="status">
      <span class="globe-view__spinner" aria-hidden="true"></span>
      正在加载地球…
    </div>

    <section class="globe-view__panel">
      <h2 class="globe-view__title">地球视图</h2>
      <label class="globe-view__switch">
        <input v-model="showCities" type="checkbox" />
        城市
      </label>
      <label class="globe-view__switch">
        <input v-model="showProvinceLabels" type="checkbox" />
        省名
      </label>
      <label class="globe-view__switch">
        <input v-model="showRoads" type="checkbox" />
        路网（放大后显示）
      </label>
      <label class="globe-view__switch">
        <input v-model="showColumns" type="checkbox" />
        3D 柱体（按面积）
      </label>
      <label class="globe-view__switch">
        <input v-model="showFlows" type="checkbox" />
        城市流向弧线
      </label>
      <p v-if="showFlows" class="globe-view__tip">弧线为示意流向：流光从起点飞向终点</p>
      <p
        v-if="analysisOverlay?.features?.length || analysisOverlay?.bufferFeatures?.length"
        class="globe-view__tip"
      >
        分析结果：颜色=省份，柱高=覆盖面积；淡橙体为缓冲范围
      </p>
      <p v-if="pickedCoverage" class="globe-view__coverage">
        {{ pickedCoverage.name }} · 覆盖 {{ pickedCoverage.areaText }}（{{ pickedCoverage.percent }}%）
      </p>
      <p v-if="selected" class="globe-view__selected">
        {{ selected.name }}
        <span v-if="selected.area"> · {{ formatArea(selected.area) }}</span>
      </p>
      <p v-else-if="!pickedCoverage" class="globe-view__tip">点击省份、城市或分析柱体查看信息</p>
    </section>

    <p v-if="error" class="globe-view__error">{{ error }}</p>
    <p class="globe-view__hint">拖拽旋转 · 滚轮缩放 · 右键平移</p>
  </div>
</template>

<script setup>
  import { onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import {
    MAX_COLUMN_HEIGHT,
    buildFlowArcPoints,
    columnHeightForArea,
  } from './globeMath.js';
  import { createFlowArcMaterialProperty } from './flowArcMaterial.js';
  import {
    buildCoverageEntries,
    bufferHeightForDistance,
    easeOutCubic,
  } from './analysisSymbology.js';

  defineOptions({ name: 'gis-globe-view' });

  const props = defineProps({
    /** 省级要素：{ id, properties, geometry }，经纬度 GeoJSON */
    features: { type: Array, default: () => [] },
    /** 与二维地图共享的选中 id */
    selectedId: { type: [String, Number], default: null },
    /** 二维空间分析的交集结果，切到地球后直接叠加 */
    analysisOverlay: { type: Object, default: null },
    /** 与二维地图同步的底图 id */
    basemapId: { type: String, default: 'satellite' },
    choropleth: { type: Boolean, default: true },
    opacity: { type: Number, default: 0.72 },
    choroplethColors: { type: Array, default: () => [] },
  });

  const emit = defineEmits(['select']);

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

  /** 流向弧线的示意线路：[起点城市, 终点城市]，方向由起点指向终点 */
  const FLOW_ROUTES = [
    ['北京', '上海'],
    ['北京', '广州'],
    ['北京', '成都'],
    ['北京', '西安'],
    ['北京', '武汉'],
    ['上海', '广州'],
    ['上海', '成都'],
    ['上海', '武汉'],
    ['广州', '重庆'],
    ['广州', '成都'],
    ['成都', '西安'],
    ['武汉', '西安'],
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
  const showCities = ref(true);
  const showProvinceLabels = ref(true);
  const showRoads = ref(true);
  const showColumns = ref(true);
  const showFlows = ref(true);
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
  let cityEntities = [];
  let provinceLabelEntities = [];
  let flowEntities = [];
  let columnEdgeEntities = [];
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
      cesium.Color.fromCssColorString('#22d3ee').withAlpha(showColumns.value ? 0.85 : 0.5)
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

  function computeBreaks() {
    const values = props.features
      .map((feature) => feature.properties?.area ?? 0)
      .sort((a, b) => a - b);
    if (!values.length) return [];
    const steps = Math.max(props.choroplethColors.length, 2);
    const breaks = [];
    for (let i = 1; i < steps; i += 1) {
      breaks.push(values[Math.min(values.length - 1, Math.floor((i / steps) * values.length))]);
    }
    return breaks;
  }

  function colorForArea(area, breaks) {
    const colors = props.choroplethColors;
    if (!colors.length) return '#0fdc78';
    let index = breaks.findIndex((breakValue) => area <= breakValue);
    if (index === -1) index = breaks.length;
    return colors[Math.min(index, colors.length - 1)];
  }

  /** 应用二维地图同一套分级设色/透明度 */
  function applyProvinceStyle() {
    if (!provinceDataSource || !cesium) return;
    clearHighlight();
    const breaks = props.choropleth ? computeBreaks() : [];
    const columns = showColumns.value;

    provinceDataSource.entities.values.forEach((entity) => {
      if (!entity.polygon) return;
      const color = props.choropleth
        ? cesium.Color.fromCssColorString(colorForArea(readProperty(entity, 'area') ?? 0, breaks))
        : cesium.Color.fromCssColorString('#0fdc78');
      // 拉伸成柱体时用更实的材质，并关闭 Cesium 自带的 polygon 轮廓线：
      // 1px 轮廓叠在半透明侧面上会出现断断续续的虚线感，清晰顶边改由顶面折线勾勒
      const alpha = columns
        ? Math.max(props.choropleth ? props.opacity : 0.82, 0.85)
        : props.choropleth
          ? props.opacity
          : 0.14 * props.opacity;
      entity.polygon.material = new cesium.ColorMaterialProperty(color.withAlpha(alpha));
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
            fillColor: cesium.Color.fromCssColorString('#fbbf24'),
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

  /** 沿示意线路绘制高抛的流向弧线：整条线保留淡色底光，流光从起点滑向终点 */
  function addFlowArcs() {
    if (!viewer || !cesium) return;
    const byName = new Map(CITIES.map((city) => [city.name, city]));
    const created = [];

    FLOW_ROUTES.forEach(([fromName, toName], routeIndex) => {
      const from = byName.get(fromName);
      const to = byName.get(toName);
      if (!from || !to) return;

      const positions = buildFlowArcPoints([from.lon, from.lat], [to.lon, to.lat]).map(
        ([lon, lat, height]) => cesium.Cartesian3.fromDegrees(lon, lat, height)
      );

      const entity = viewer.entities.add({
        properties: { kind: 'flow' },
        polyline: {
          positions,
          width: 5,
          material: createFlowArcMaterialProperty(cesium, {
            // 每条线路错开相位，避免所有弧线同时高亮
            phase: (routeIndex / FLOW_ROUTES.length) * 2.0,
          }),
          // 采样点已经带高度，按直线段连起来即可，不要再让 Cesium 重算测地线
          arcType: cesium.ArcType.NONE,
        },
      });
      entity.show = showFlows.value;
      created.push(entity);
    });

    flowEntities = created;
  }

  function bindClick() {
    clickHandler = new cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
    clickHandler.setInputAction((movement) => {
      const picked = viewer.scene.pick(movement.position);
      const entity = picked?.id;
      const kind = readProperty(entity, 'kind');
      // 点在流向弧线、柱体顶边、分析标签等辅助要素上不应清空当前省份选中
      if (
        entity &&
        (kind === 'flow' ||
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

  /** 分析结果的 3D 表达：缓冲范围半透明体，覆盖碎片按省份着色并拉伸，带顶部标签与生长动画 */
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
    const overlayFeatures = collection?.features ?? [];
    const bufferFeatures = collection?.bufferFeatures ?? [];
    if (!overlayFeatures.length && !bufferFeatures.length) return;

    const growthTargets = [];
    const revealEntities = [];
    let flyTarget = null;

    /** 取多边形外环（含 MultiPolygon） */
    const exteriorRings = (geometry) => {
      const polygons =
        geometry?.type === 'Polygon'
          ? [geometry.coordinates]
          : geometry?.type === 'MultiPolygon'
            ? geometry.coordinates
            : [];
      return polygons.map((polygon) => polygon?.[0]).filter((ring) => ring?.length);
    };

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

      const { entries, topIds } = buildCoverageEntries(overlayFeatures);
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
    if (flyTarget) viewer.flyTo(flyTarget, { duration: 1.2 });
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
    addFlowArcs();
    bindClick();

    if (props.features.length) {
      provinceDataSource = await cesium.GeoJsonDataSource.load(
        toFeatureCollection(props.features),
        {
          stroke: cesium.Color.fromCssColorString('#22d3ee'),
          fill: cesium.Color.fromCssColorString('#0fdc78').withAlpha(0.14),
          strokeWidth: 2,
        }
      );
      if (!viewer) return;
      viewer.dataSources.add(provinceDataSource);
      applyProvinceStyle();
      applyColumnExtrusion();
      addProvinceLabels();
    }

    if (
      props.analysisOverlay?.features?.length ||
      props.analysisOverlay?.bufferFeatures?.length
    ) {
      await applyAnalysisOverlay();
    } else if (props.selectedId != null) {
      applySelectionFromParent();
      flyToSelected();
    }
  }

  watch(showCities, (visible) => {
    cityEntities.forEach((entity) => {
      entity.show = visible;
    });
  });

  watch(showProvinceLabels, (visible) => {
    provinceLabelEntities.forEach((entity) => {
      entity.show = visible;
    });
  });

  watch(showRoads, (visible) => {
    if (transportLayer) transportLayer.show = visible;
  });

  watch(showColumns, () => {
    applyProvinceStyle();
    applyColumnExtrusion();
  });

  watch(showFlows, (visible) => {
    flowEntities.forEach((entity) => {
      entity.show = visible;
    });
  });

  watch(
    () => props.basemapId,
    () => applyBaseImagery()
  );

  watch(
    () => [props.choropleth, props.opacity, props.selectedId],
    () => applyProvinceStyle()
  );

  watch(
    () => props.analysisOverlay,
    () => applyAnalysisOverlay()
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
    flowEntities = [];
    columnEdgeEntities = [];
    analysisEdgeEntities = [];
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
    width: 200px;
    padding: 10px 12px;
    border-radius: 10px;
    background: rgba(15, 23, 42, 0.72);
    box-shadow: 0 8px 28px rgba(0, 0, 0, 0.35);
    color: #e2e8f0;
    backdrop-filter: blur(6px);
  }

  .globe-view__title {
    margin: 0 0 6px;
    font-size: 12px;
    font-weight: 600;
    color: #7dd3fc;
  }

  .globe-view__switch {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 4px 0;
    font-size: 12px;
    color: #cbd5e1;
    cursor: pointer;
  }

  .globe-view__switch input {
    accent-color: #0fdc78;
  }

  .globe-view__selected {
    margin: 8px 0 0;
    padding-top: 6px;
    border-top: 1px solid rgba(148, 163, 184, 0.25);
    font-size: 12px;
    color: #f8fafc;
  }

  .globe-view__coverage {
    margin: 8px 0 0;
    padding-top: 6px;
    border-top: 1px solid rgba(148, 163, 184, 0.25);
    font-size: 12px;
    line-height: 17px;
    color: #fed7aa;
  }

  .globe-view__tip {
    margin: 8px 0 0;
    font-size: 11px;
    color: #94a3b8;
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
</style>
