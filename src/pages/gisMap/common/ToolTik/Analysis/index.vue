<template>
  <div class="map-analysis" :style="style">
    <button
      v-if="!open && showTrigger"
      type="button"
      :class="['analysis-trigger', placementClass]"
      :style="offsetStyle"
      @click="openPanel"
    >
      合规预检
    </button>

    <!-- 右侧抽屉：预检是页面的主功能，打开时覆盖右侧控制卡 -->
    <section v-if="open" class="analysis-panel" role="dialog" aria-label="用地选址合规预检">
      <header class="panel-head">
        <span class="panel-title">合规预检</span>
        <button type="button" class="icon-btn" title="关闭" aria-label="关闭预检面板" @click="closePanel">
          ×
        </button>
      </header>

      <p class="chain">拟用地范围 × 核查图层 · 浏览器本地计算</p>

      <div class="field">
        <label class="field-label">拟用地范围</label>
        <div v-if="parcel" class="target">
          <span class="target-name">{{ parcel.name }}</span>
          <span class="muted">{{ formatAreaHa(parcel.area) }}</span>
        </div>
        <div v-else class="target muted">请先使用示例地块，或在地图上绘制拟用地范围</div>
      </div>

      <div class="field">
        <label class="field-label">核查图层</label>
        <div class="layers">
          <label v-for="layer in layers" :key="layer.key" class="layer-option">
            <input
              type="checkbox"
              :checked="checkedKeys.includes(layer.key)"
              :disabled="running"
              @change="toggleLayer(layer.key)"
            />
            <span>{{ layer.name }}</span>
          </label>
        </div>
      </div>

      <div class="field">
        <label class="switch-line">
          <input v-model="safetyEnabled" type="checkbox" :disabled="running" />
          <span>外扩安全距离</span>
        </label>
        <div v-if="safetyEnabled" class="safety-row">
          <select v-model.number="safetyDistance" :disabled="running" aria-label="安全距离">
            <option v-for="preset in SAFETY_DISTANCE_PRESETS" :key="preset" :value="preset">
              {{ preset / 1000 }} km
            </option>
          </select>
          <span class="muted">按外扩后的范围参与叠加</span>
        </div>
      </div>

      <div class="actions">
        <button
          type="button"
          class="btn primary"
          :disabled="running || !parcel || !checkedKeys.length"
          @click="runPreflight"
        >
          {{ running ? '预检中…' : '开始预检' }}
        </button>
        <button v-if="running" type="button" class="btn" @click="cancelRun">取消</button>
        <button type="button" class="btn" :disabled="!hasResult || running" @click="clearResult">
          清除结果
        </button>
      </div>

      <p v-if="error" class="error">{{ error }}</p>
      <p v-else-if="running" class="hint">{{ progressText }}</p>

      <template v-if="hasResult">
        <section :class="['conclusion', `is-${result.conclusion.level}`]">
          <div class="conclusion-head">
            <span class="level-badge">{{ result.conclusion.levelLabel }}</span>
            <span class="conclusion-title">{{ result.conclusion.title }}</span>
          </div>
          <p class="conclusion-summary">{{ result.conclusion.summary }}</p>
        </section>

        <dl class="meta">
          <div>
            <dt>预检范围</dt>
            <dd>{{ result.areaText }}</dd>
          </div>
          <div>
            <dt>占压图斑</dt>
            <dd>{{ result.overlayCount }} 个</dd>
          </div>
          <div>
            <dt>涉及类型</dt>
            <dd>{{ result.rows.length }} 类</dd>
          </div>
          <div>
            <dt>耗时</dt>
            <dd>{{ durationText }}</dd>
          </div>
        </dl>

        <section v-if="schemeScore" class="score">
          <div class="score-head">
            <span class="score-title">综合得分</span>
            <select v-model="scoreTemplateId" class="score-select" aria-label="评分权重模板">
              <option
                v-for="template in SCORE_TEMPLATES"
                :key="template.id"
                :value="template.id"
                :title="template.description"
              >
                {{ template.name }}
              </option>
            </select>
          </div>
          <div class="score-main">
            <strong class="score-value">{{ schemeScore.score.toFixed(1) }}</strong>
            <span class="score-unit">/ 100</span>
            <span :class="['score-grade', `is-${schemeScore.gradeTone}`]">
              {{ schemeScore.gradeLabel }}
            </span>
            <span class="score-template">{{ schemeScore.templateName }}</span>
          </div>
          <div class="score-factors">
            <div
              v-for="factor in schemeScore.factors"
              :key="factor.key"
              class="score-factor"
              :title="`权重 ${factor.weight}，扣分 ${factor.deductionText}`"
            >
              <span class="factor-label">{{ factor.label }}</span>
              <span class="factor-track">
                <i :style="{ width: `${Math.min(100, factor.ratio * 100)}%` }"></i>
              </span>
              <span class="factor-deduct">{{ factor.deductionText }}</span>
            </div>
          </div>
          <p class="score-summary">{{ schemeScore.summary }}</p>
        </section>

        <div class="table">
          <div class="table-row head">
            <span>类型</span>
            <span>占压面积</span>
            <span>占比</span>
          </div>
          <div v-for="row in result.rows" :key="row.key" class="table-row">
            <span class="cell-key" :title="row.key">
              <i class="dot" :style="{ backgroundColor: rowColor(row.key) }"></i>{{ row.key }}
            </span>
            <span class="cell-area">{{ row.areaText }}</span>
            <span class="cell-percent">
              <i
                class="bar"
                :style="{
                  width: `${Math.max(2, row.ratio * 100)}%`,
                  backgroundColor: rowColor(row.key),
                }"
              ></i>
              <em>{{ row.ratioText }}</em>
            </span>
          </div>
        </div>

        <p class="note">各类型占压面积可能重叠，占比分别以{{ result.areaLabel }}为分母，不作加总。</p>

        <section class="avoid">
          <div class="avoid-head">
            <span class="avoid-title">智能避让</span>
            <button
              type="button"
              class="btn"
              :disabled="avoiding || running"
              @click="generateAvoidance"
            >
              {{ avoiding ? '生成中…' : '生成避让建议' }}
            </button>
          </div>
          <div class="avoid-cats">
            <label v-for="option in AVOID_OPTIONS" :key="option.key" class="avoid-check">
              <input
                v-model="avoidCategories"
                type="checkbox"
                :value="option.key"
                :disabled="avoiding"
              />
              <span>避让{{ option.label }}</span>
            </label>
          </div>
          <template v-if="avoidance">
            <p :class="['avoid-status', `is-${avoidance.tone}`]">{{ avoidance.advice }}</p>
            <dl class="avoid-meta">
              <div>
                <dt>剩余面积</dt>
                <dd>{{ avoidance.remainingAreaText }}（{{ avoidance.remainingRatioText }}）</dd>
              </div>
              <div>
                <dt>减少面积</dt>
                <dd>{{ avoidance.reducedAreaText }}</dd>
              </div>
              <div>
                <dt>建议方案得分</dt>
                <dd>
                  {{ suggestionScore ? `${suggestionScore.score.toFixed(1)} 分 · ${suggestionScore.gradeLabel}` : '—' }}
                </dd>
              </div>
              <div>
                <dt>建议方案结论</dt>
                <dd>
                  {{
                    suggestionResult
                      ? `${suggestionResult.conclusion.levelLabel} · ${suggestionResult.conclusion.title}`
                      : '无法生成'
                  }}
                </dd>
              </div>
            </dl>
            <p v-if="suggestionResult" class="avoid-note">
              已生成“避让建议方案”并加入方案 B 与原方案比选，地图上以绿色边界显示。
            </p>
          </template>
          <p v-else class="hint">
            选择避让图层后生成建议方案：用空间减法裁剪拟用地范围并自动复检、比选。
          </p>
        </section>

        <details v-if="sensitivity" class="scenario">
          <summary class="scenario-summary">
            What-if 敏感性分析
            <span v-if="sensitivity.criticalFactor" class="scenario-key">
              关键因素：{{ sensitivity.criticalFactor.key }}
            </span>
          </summary>
          <div class="scenario-body">
            <p class="scenario-base">
              基准：{{ sensitivity.baseline.levelLabel }} · {{ sensitivity.baseline.scoreText }} 分（{{
                sensitivity.baseline.templateName
              }}）
            </p>
            <template v-if="sensitivity.ruleScenarios.length">
              <p class="scenario-sub">规则剔除情景（其余条件不变）</p>
              <ul class="scenario-list">
                <li v-for="item in sensitivity.ruleScenarios" :key="item.key" class="scenario-item">
                  <div class="scenario-line">
                    <strong>{{ item.actionLabel }}</strong>
                    <span :class="['scenario-delta', item.scoreDelta >= 0 ? 'is-up' : 'is-down']">
                      {{ item.scoreDeltaText }} 分
                    </span>
                  </div>
                  <p class="scenario-meta">
                    {{ item.levelLabel }} · {{ item.conclusion.title }}｜得分
                    {{ item.score.toFixed(1) }}
                    <span v-if="item.critical" class="scenario-critical">关键</span>
                  </p>
                </li>
              </ul>
            </template>
            <p class="scenario-sub">权重模板敏感性</p>
            <div class="scenario-templates">
              <span
                v-for="tpl in sensitivity.templateScenarios"
                :key="tpl.templateId"
                :class="['scenario-chip', { 'is-active': tpl.active }]"
              >
                {{ tpl.templateName }} {{ tpl.score.toFixed(1) }} 分
              </span>
            </div>
            <p class="scenario-summary-text">{{ sensitivity.summary }}</p>
          </div>
        </details>

        <section class="brief">
          <div class="brief-head">
            <span class="brief-title">决策简报</span>
            <button type="button" class="link-btn" @click="copyBrief">
              {{ copied ? '已复制' : '复制简报' }}
            </button>
          </div>
          <pre class="brief-text">{{ decisionBrief?.text }}</pre>
        </section>

        <details class="evidence">
          <summary class="evidence-summary">决策依据（{{ evidenceChain.items.length }} 条）</summary>
          <ol v-if="evidenceChain.items.length" class="evidence-list">
            <li
              v-for="item in evidenceChain.items"
              :key="item.key"
              :class="['evidence-item', `is-${item.level}`]"
            >
              <div class="evidence-head">
                <span class="level-badge">{{ item.levelLabel }}</span>
                <strong class="evidence-name">{{ item.key }}</strong>
                <code class="evidence-code">{{ item.code }}</code>
              </div>
              <p class="evidence-message">{{ item.message }}</p>
              <p class="evidence-meta">
                规则：{{ item.condition }}<br />
                实际：{{ item.actual.areaText }}（占{{ result.areaLabel }} {{ item.actual.ratioText }}）<br />
                来源：{{ item.sourceText }}
              </p>
            </li>
          </ol>
          <p v-else class="hint">未触发重点管控规则。</p>
        </details>

        <div class="actions">
          <button type="button" class="btn" @click="locateResult">定位结果</button>
          <button type="button" class="btn" @click="downloadCsv">导出 CSV</button>
          <button type="button" class="btn" @click="downloadGeoJson">导出 GeoJSON</button>
        </div>

        <div class="actions">
          <button type="button" class="btn" @click="emitSaveScheme('A')">
            {{ schemes?.A ? '更新方案 A' : '存为方案 A' }}
          </button>
          <button type="button" class="btn" @click="emitSaveScheme('B')">
            {{ schemes?.B ? '更新方案 B' : '存为方案 B' }}
          </button>
        </div>

        <p class="disclaimer">{{ result.conclusion.disclaimer }}</p>
      </template>

      <section v-if="comparison" class="compare">
        <div class="compare-head">
          <span class="compare-title">双方案比选</span>
          <button type="button" class="link-btn" @click="clearSchemes">清空</button>
        </div>
        <div class="compare-names">
          <span>方案 A：{{ schemes.A?.parcelName || '—' }}</span>
          <span>方案 B：{{ schemes.B?.parcelName || '—' }}</span>
        </div>
        <div class="compare-table">
          <div class="compare-row head">
            <span>指标</span>
            <span>A</span>
            <span>B</span>
          </div>
          <div v-for="metric in comparison.metrics" :key="metric.key" class="compare-row">
            <span class="compare-metric">{{ metric.label }}</span>
            <span :class="['compare-cell', { 'is-better': metric.better === 'A' }]">
              {{ metric.aText }}
            </span>
            <span :class="['compare-cell', { 'is-better': metric.better === 'B' }]">
              {{ metric.bText }}
            </span>
          </div>
        </div>
        <p class="compare-summary">{{ comparison.summary }}</p>
      </section>

      <p v-if="!hasResult && !running && !comparison" class="hint">
        使用示例地块或绘制拟用地范围后点击开始预检，结果会叠加到地图上
      </p>
    </section>
  </div>
</template>

<script setup>
  import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
  import { LayerGroupType, LayerKind } from '../../kernel/index.js';
  import { claimPanel, releasePanel } from '../../panelRegistry.js';
  import { createAnalysisClient } from '../../analysis/worker/index.js';
  import { bboxOf } from '../../analysis/geo/normalize.js';
  import { geodesicArea } from '../../analysis/geo/geodesic.js';
  import { evaluateCompliance } from '../../domain/compliance.js';
  import { compareSchemes } from '../../domain/compare.js';
  import { buildDecisionBrief, buildEvidenceChain } from '../../domain/explain.js';
  import { buildPreflightCsv, buildPreflightGeoJson } from '../../domain/export.js';
  import { buildSensitivityAnalysis } from '../../domain/scenarios.js';
  import { DEFAULT_SCORE_TEMPLATE, SCORE_TEMPLATES, evaluateSchemeScore } from '../../domain/scoring.js';
  import { formatAreaHa } from '../../domain/format.js';
  import { CONTROL_LAYERS, LAND_USE_CATEGORIES } from '../../domain/landUse.js';
  import {
    AVOID_OPTIONS,
    DEFAULT_AVOID_CATEGORIES,
    buildAvoidanceSummary,
  } from '../../domain/recommend.js';
  import {
    DEFAULT_SAFETY_DISTANCE,
    SAFETY_DISTANCE_PRESETS,
    createAggregateSteps,
    createBufferSteps,
    createDifferenceSteps,
    createOverlaySteps,
    formatDuration,
    summarizePreflightRows,
    toFeaturePayload,
  } from './analysisChain.js';

  defineOptions({ name: 'com-map-analysis' });

  /** 与其它工具浮层互斥的标识 */
  const PANEL_ID = 'analysis';

  const BUFFER_LAYER_ID = 'analysis:buffer';
  const OVERLAY_LAYER_PREFIX = 'analysis:overlay:';
  const SUGGESTION_LAYER_ID = 'analysis:suggestion';

  const props = defineProps({
    /** 渲染内核实例 */
    kernel: { type: Object, default: null },
    /** 当前拟用地范围：{ id, name, area, geometry } */
    parcel: { type: Object, default: null },
    /** 可勾选的核查图层清单 */
    layers: { type: Array, default: () => [] },
    /** 已勾选的核查图层键 */
    checkedKeys: { type: Array, default: () => [] },
    /** 勾选图层汇总后的叠加目标要素（经纬度几何） */
    targetFeatures: { type: Array, default: () => [] },
    /** 已核查的业务类别，用于判断是否核查了城镇开发边界 */
    checkedCategories: { type: Array, default: () => [] },
    /** 已保存的两个比选方案：{ A, B } */
    schemes: { type: Object, default: null },
    /** 是否显示内置触发按钮；由页面主按钮控制时传 false */
    showTrigger: { type: Boolean, default: true },
    /** 触发按钮的停靠位置 */
    placement: { type: String, default: 'top-right' },
    offsetX: { type: Number, default: 0 },
    offsetY: { type: Number, default: 0 },
    style: { type: Object, default: () => ({}) },
  });

  const emits = defineEmits([
    'complete',
    'clear',
    'checked-change',
    'save-scheme',
    'clear-schemes',
    'avoidance',
    'score-change',
  ]);

  const open = ref(false);
  const running = ref(false);
  const error = ref('');
  const progressStep = ref(0);
  const progressTotal = ref(0);
  const safetyEnabled = ref(false);
  const safetyDistance = ref(DEFAULT_SAFETY_DISTANCE);

  const result = shallowRef(null);
  const copied = ref(false);
  let copyTimer = 0;
  /** 多因子评分权重模板，切换后综合得分与同等级方案比选同步重算 */
  const scoreTemplateId = ref(DEFAULT_SCORE_TEMPLATE);
  /** 智能避让状态 */
  const avoidCategories = ref([...DEFAULT_AVOID_CATEGORIES]);
  const avoiding = ref(false);
  const avoidance = shallowRef(null);
  const suggestionResult = shallowRef(null);
  const suggestionGeometry = shallowRef(null);
  /** 原始算子结果，内核重建（切投影）后用来重新上图 */
  const rawLayers = shallowRef({ buffer: null, overlay: null });
  /** 当前在地图上挂载的占压分类图层 id */
  let overlayLayerIds = [];

  const placementClass = `is-${props.placement}`;
  const offsetStyle = computed(() => ({
    transform: `translate(${props.offsetX}px, ${props.offsetY}px)`,
  }));

  const hasResult = computed(() => Boolean(result.value));
  const comparison = computed(() => {
    const schemeA = props.schemes?.A;
    const schemeB = props.schemes?.B;
    return schemeA && schemeB
      ? compareSchemes(schemeA, schemeB, { templateId: scoreTemplateId.value })
      : null;
  });
  const schemeScore = computed(() =>
    result.value ? evaluateSchemeScore(result.value, { templateId: scoreTemplateId.value }) : null
  );
  const suggestionScore = computed(() =>
    suggestionResult.value
      ? evaluateSchemeScore(suggestionResult.value, { templateId: scoreTemplateId.value })
      : null
  );
  const evidenceChain = computed(() => buildEvidenceChain(result.value ?? {}));
  const sensitivity = computed(() =>
    result.value
      ? buildSensitivityAnalysis(result.value, {
          checkedCategories: props.checkedCategories,
          templateId: scoreTemplateId.value,
        })
      : null
  );
  const decisionBrief = computed(() =>
    result.value
      ? buildDecisionBrief(result.value, {
          comparison: comparison.value,
          score: schemeScore.value,
        })
      : null
  );
  const durationText = computed(() => formatDuration(result.value?.duration ?? 0));

  // 把当前综合得分（含权重模板）同步给页面，供地球视图与 2D 保持同一决策口径
  watch(
    schemeScore,
    (score) => {
      emits('score-change', score ?? null);
    },
    { immediate: true }
  );
  const progressText = computed(() =>
    progressTotal.value ? `预检中… 第 ${progressStep.value}/${progressTotal.value} 段` : '预检中…'
  );

  /** 长驻 Worker：算子每次只跑一段，段间结果由主线程显式传回 */
  let client = null;
  /** 当前预检任务的取消句柄 */
  let runController = null;

  function ensureClient() {
    if (!client) client = createAnalysisClient();
    return client;
  }

  function abortRun() {
    runController?.abort();
    runController = null;
  }

  function resetClient() {
    abortRun();
    running.value = false;
    client?.terminate();
    client = null;
  }

  /** 预检对象、核查图层或外扩参数变化后旧结果失效，避免面板与地图对不上 */
  watch(
    () => [
      props.parcel?.id ?? null,
      props.checkedKeys.join(','),
      safetyEnabled.value,
      safetyDistance.value,
    ],
    () => {
      if (running.value || avoiding.value) {
        abortRun();
        running.value = false;
        avoiding.value = false;
        progressStep.value = 0;
        progressTotal.value = 0;
      }
      if (
        result.value ||
        rawLayers.value.buffer ||
        rawLayers.value.overlay ||
        suggestionResult.value ||
        avoidance.value
      ) {
        clearResult();
      }
    }
  );

  function toggleLayer(key) {
    const next = props.checkedKeys.includes(key)
      ? props.checkedKeys.filter((item) => item !== key)
      : [...props.checkedKeys, key];
    emits('checked-change', next);
  }

  /** 占压类型 → 地图配色，与图例、业务字典保持同一口径 */
  function styleForCategory(category) {
    const landUse = LAND_USE_CATEGORIES[category];
    if (landUse) {
      return {
        style: {
          fillColor: landUse.color,
          strokeColor: landUse.strokeColor,
          strokeWidth: 1.2,
        },
        opacity: 0.85,
      };
    }
    const control = CONTROL_LAYERS[category];
    if (control) {
      return {
        style: {
          fillColor: control.fillColor,
          strokeColor: control.strokeColor,
          strokeWidth: 1.5,
        },
        opacity: 1,
      };
    }
    return {
      style: {
        fillColor: 'rgba(148, 163, 184, 0.45)',
        strokeColor: '#475569',
        strokeWidth: 1.2,
      },
      opacity: 1,
    };
  }

  function rowColor(key) {
    return LAND_USE_CATEGORIES[key]?.color ?? CONTROL_LAYERS[key]?.color ?? '#94A3B8';
  }

  function removeLayerIfExists(instance, id) {
    if (instance?.getLayer?.(id)) instance.removeLayer(id);
  }

  function clearLayers(instance = props.kernel) {
    if (!instance) return;
    removeLayerIfExists(instance, BUFFER_LAYER_ID);
    for (const id of overlayLayerIds) removeLayerIfExists(instance, id);
    overlayLayerIds = [];
  }

  function clearSuggestionLayer(instance = props.kernel) {
    if (instance) removeLayerIfExists(instance, SUGGESTION_LAYER_ID);
    suggestionGeometry.value = null;
  }

  /** 避让建议范围：绿色虚线感描边，压在占压图斑之上 */
  function drawSuggestionLayer(kernel, geometry) {
    if (!kernel || !geometry) return;
    removeLayerIfExists(kernel, SUGGESTION_LAYER_ID);
    kernel.addLayer({
      id: SUGGESTION_LAYER_ID,
      kind: LayerKind.VECTOR,
      groupType: LayerGroupType.ANALYSIS,
      zIndex: 405,
      features: [{ id: 'avoidance-suggestion', geometry, properties: { name: '避让建议范围' } }],
      style: {
        fillColor: 'rgba(16, 185, 129, 0.16)',
        strokeColor: '#059669',
        strokeWidth: 2,
      },
    });
  }

  function resetAvoidance() {
    clearSuggestionLayer();
    avoidance.value = null;
    suggestionResult.value = null;
  }

  function drawResult(bufferLayer, overlayLayer) {
    const kernel = props.kernel;
    if (!kernel) return;
    clearLayers(kernel);

    if (bufferLayer?.features?.length) {
      kernel.addLayer({
        id: BUFFER_LAYER_ID,
        kind: LayerKind.VECTOR,
        groupType: LayerGroupType.ANALYSIS,
        features: bufferLayer.features,
        style: {
          fillColor: 'rgba(245, 158, 11, 0.10)',
          strokeColor: '#f59e0b',
          strokeWidth: 1.6,
        },
      });
    }

    // 占压图斑按业务类型分图层着色，颜色与图例、统计卡一致
    const groups = new Map();
    for (const feature of overlayLayer?.features ?? []) {
      const category = feature?.properties?.overlay?.category || '未分类';
      if (!groups.has(category)) groups.set(category, []);
      groups.get(category).push(feature);
    }

    let index = 0;
    for (const [category, features] of groups) {
      const id = `${OVERLAY_LAYER_PREFIX}${index}`;
      const { style, opacity } = styleForCategory(category);
      kernel.addLayer({
        id,
        kind: LayerKind.VECTOR,
        groupType: LayerGroupType.ANALYSIS,
        zIndex: 401 + index,
        features,
        style,
        opacity,
      });
      overlayLayerIds.push(id);
      index += 1;
    }
  }

  function clearResult() {
    clearLayers();
    resetAvoidance();
    rawLayers.value = { buffer: null, overlay: null };
    result.value = null;
    error.value = '';
    emits('clear');
  }

  /** 外扩后的范围面积作为占比分母；未外扩时直接用拟用地面积 */
  function resolveAnalysisArea(bufferLayer, parcel) {
    const geometry = bufferLayer?.features?.[0]?.geometry;
    if (!geometry) return parcel.area;
    const area = geodesicArea(geometry);
    return Number.isFinite(area) && area > 0 ? area : parcel.area;
  }

  async function copyBrief() {
    const text = decisionBrief.value?.text;
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      textarea.remove();
    }
    copied.value = true;
    if (copyTimer) clearTimeout(copyTimer);
    copyTimer = setTimeout(() => {
      copied.value = false;
      copyTimer = 0;
    }, 1800);
  }

  /**
   * 智能避让：拟用地范围 − 需避让图层 → 剩余范围自动复检并作为建议方案
   * 结果通过 avoidance 事件交给页面自动与原方案进行 A/B 比选
   */
  async function generateAvoidance() {
    if (!result.value || !props.parcel?.geometry || avoiding.value || running.value) return null;
    const categories = avoidCategories.value.filter(Boolean);
    if (!categories.length) {
      error.value = '请至少选择一种避让图层';
      return null;
    }
    const avoidFeatures = (props.targetFeatures ?? []).filter((feature) =>
      categories.includes(feature.properties?.category)
    );
    if (!avoidFeatures.length) {
      error.value = '当前勾选的核查图层中没有可避让的类型';
      return null;
    }

    abortRun();
    const controller = new AbortController();
    runController = controller;
    const { signal } = controller;
    avoiding.value = true;
    error.value = '';
    resetAvoidance();
    emits('clear-schemes');

    const startedAt = performance.now();

    try {
      const instance = ensureClient();
      await instance.init([]);
      if (signal.aborted) return null;

      const parcelPayload = toFeaturePayload([
        {
          id: props.parcel.id,
          geometry: props.parcel.geometry,
          properties: { name: props.parcel.name },
        },
      ]);
      const diffLayer = (
        await instance.run(createDifferenceSteps({ targetFeatures: avoidFeatures }), {
          source: { features: parcelPayload, count: parcelPayload.length },
          signal,
        })
      ).data;
      if (signal.aborted) return null;

      const remainingFeature = diffLayer?.features?.[0] ?? null;
      const remainingArea = remainingFeature?.geometry
        ? geodesicArea(remainingFeature.geometry)
        : 0;
      const summary = buildAvoidanceSummary({
        originalArea: props.parcel.area,
        remainingArea,
        avoidCategories: categories,
      });
      avoidance.value = summary;
      if (!summary.possible || !remainingFeature?.geometry) return null;

      const suggestionParcel = {
        id: `suggestion-${props.parcel.id}`,
        name: `${props.parcel.name}（避让建议）`,
        area: remainingArea,
        geometry: remainingFeature.geometry,
        kind: 'parcel',
        source: 'suggested',
      };

      suggestionGeometry.value = remainingFeature.geometry;
      drawSuggestionLayer(props.kernel, remainingFeature.geometry);

      const suggestionPayload = toFeaturePayload([
        {
          id: suggestionParcel.id,
          geometry: suggestionParcel.geometry,
          properties: { name: suggestionParcel.name },
        },
      ]);
      const overlayLayer = (
        await instance.run(createOverlaySteps({ targetFeatures: props.targetFeatures }), {
          source: { features: suggestionPayload, count: suggestionPayload.length },
          signal,
        })
      ).data;
      if (signal.aborted) return null;

      const table = (
        await instance.run(createAggregateSteps(), {
          source: toFeaturePayload(overlayLayer?.features ?? []),
          signal,
        })
      ).data;
      if (signal.aborted) return null;

      const conclusion = evaluateCompliance(table?.rows ?? [], {
        parcelArea: remainingArea,
        checked: props.checkedCategories,
        areaLabel: '拟用地',
      });
      const rows = summarizePreflightRows(table?.rows ?? [], remainingArea);
      const suggestion = {
        duration: performance.now() - startedAt,
        buffered: false,
        area: remainingArea,
        areaText: formatAreaHa(remainingArea),
        areaLabel: '拟用地',
        parcelId: suggestionParcel.id,
        parcelName: suggestionParcel.name,
        parcelGeometry: suggestionParcel.geometry,
        parcelArea: remainingArea,
        bufferCount: 0,
        overlayCount: overlayLayer?.count ?? 0,
        rows,
        totals: table?.totals ?? {},
        conclusion,
        bbox: overlayLayer?.bbox ?? bboxOf(remainingFeature.geometry),
        overlayFeatures: overlayLayer?.features ?? [],
        bufferFeatures: [],
        avoidance: summary,
      };
      suggestionResult.value = suggestion;
      emits('avoidance', suggestion);
      return suggestion;
    } catch (err) {
      if (!signal.aborted) error.value = err?.message || '避让建议生成失败';
      return null;
    } finally {
      avoiding.value = false;
      if (runController === controller) runController = null;
    }
  }

  function emitSaveScheme(slot) {
    if (!result.value) return;
    emits('save-scheme', slot);
  }

  function clearSchemes() {
    emits('clear-schemes');
  }

  function sanitizeFilePart(text) {
    const value = String(text ?? '')
      .replace(/[\\/:*?"<>|\s]+/g, '_')
      .slice(0, 40);
    return value || '预检结果';
  }

  function downloadText(filename, content, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function exportPayload() {
    const data = result.value;
    if (!data) return null;
    return { ...data, parcelName: data.parcelName || props.parcel?.name || '' };
  }

  function downloadCsv() {
    const payload = exportPayload();
    if (!payload) return;
    downloadText(
      `${sanitizeFilePart(payload.parcelName)}_合规预检.csv`,
      `\uFEFF${buildPreflightCsv(payload)}`,
      'text/csv;charset=utf-8'
    );
  }

  function downloadGeoJson() {
    const payload = exportPayload();
    if (!payload) return;
    downloadText(
      `${sanitizeFilePart(payload.parcelName)}_合规预检.geojson`,
      JSON.stringify(buildPreflightGeoJson(payload), null, 2),
      'application/geo+json'
    );
  }

  async function runPreflight() {
    if (!props.parcel?.geometry) {
      error.value = '请先使用示例地块，或在地图上绘制拟用地范围';
      return null;
    }
    if (!props.targetFeatures?.length) {
      error.value = '请至少勾选一个核查图层';
      return null;
    }

    // 上一次还没结束就再次执行，先取消旧的，避免结果互相覆盖
    abortRun();
    const controller = new AbortController();
    runController = controller;
    const { signal } = controller;

    if (result.value || rawLayers.value.buffer || rawLayers.value.overlay) clearResult();

    running.value = true;
    error.value = '';
    progressStep.value = 0;
    result.value = null;
    rawLayers.value = { buffer: null, overlay: null };

    const startedAt = performance.now();

    try {
      const instance = ensureClient();
      // Worker 只负责空间运算；核查目标图层随叠加步骤传入，init 用空数据集即可
      await instance.init([]);
      if (signal.aborted) return;

      const parcelPayload = toFeaturePayload([
        {
          id: props.parcel.id,
          geometry: props.parcel.geometry,
          properties: { name: props.parcel.name },
        },
      ]);
      const parcelLayer = { features: parcelPayload, count: parcelPayload.length };

      const bufferSteps = createBufferSteps({
        enabled: safetyEnabled.value,
        distance: safetyDistance.value,
      });
      progressTotal.value = bufferSteps.length ? 3 : 2;
      let step = 0;
      let bufferLayer = null;
      let overlaySource = parcelLayer;

      if (bufferSteps.length) {
        step += 1;
        progressStep.value = step;
        bufferLayer = (await instance.run(bufferSteps, { source: parcelLayer, signal })).data;
        if (signal.aborted) return;
        if (!bufferLayer?.features?.length) {
          throw new Error('外扩安全距离失败，请调整距离后重试');
        }
        overlaySource = {
          features: toFeaturePayload(bufferLayer.features),
          count: bufferLayer.features.length,
        };
      }

      step += 1;
      progressStep.value = step;
      const overlayLayer = (
        await instance.run(createOverlaySteps({ targetFeatures: props.targetFeatures }), {
          source: overlaySource,
          signal,
        })
      ).data;
      if (signal.aborted) return;

      step += 1;
      progressStep.value = step;
      const table = (
        await instance.run(createAggregateSteps(), {
          source: toFeaturePayload(overlayLayer?.features ?? []),
          signal,
        })
      ).data;
      if (signal.aborted) return;

      const duration = performance.now() - startedAt;
      const buffered = Boolean(bufferLayer);
      const analysisArea = resolveAnalysisArea(bufferLayer, props.parcel);
      const areaLabel = buffered ? '核查范围' : '拟用地';
      const conclusion = evaluateCompliance(table?.rows ?? [], {
        parcelArea: analysisArea,
        checked: props.checkedCategories,
        areaLabel,
      });
      const rows = summarizePreflightRows(table?.rows ?? [], analysisArea);

      rawLayers.value = { buffer: bufferLayer, overlay: overlayLayer };
      drawResult(bufferLayer, overlayLayer);

      result.value = {
        duration,
        buffered,
        area: analysisArea,
        areaText: formatAreaHa(analysisArea),
        areaLabel,
        parcelId: props.parcel.id,
        parcelName: props.parcel.name,
        parcelGeometry: props.parcel.geometry,
        parcelArea: props.parcel.area,
        bufferCount: bufferLayer?.count ?? 0,
        overlayCount: overlayLayer?.count ?? 0,
        rows,
        totals: table?.totals ?? {},
        conclusion,
        bbox: overlayLayer?.bbox ?? bufferLayer?.bbox ?? bboxOf(props.parcel.geometry),
        overlayFeatures: overlayLayer?.features ?? [],
        bufferFeatures: bufferLayer?.features ?? [],
      };
      emits('complete', result.value);
      return result.value;
    } catch (err) {
      // 主动取消不当作错误
      if (!signal.aborted) error.value = err?.message || '预检失败';
      return null;
    } finally {
      // 只有仍是当前任务时才收尾，避免旧任务覆盖新任务的状态
      if (runController === controller) {
        runController = null;
        running.value = false;
      }
    }
  }

  function cancelRun() {
    if (!running.value) return;
    abortRun();
    running.value = false;
    progressStep.value = 0;
    progressTotal.value = 0;
    error.value = '';
  }

  function locateResult() {
    const bbox = result.value?.bbox;
    if (!bbox) return;
    props.kernel?.fitLonLatExtent(bbox);
  }

  function openPanel() {
    claimPanel(PANEL_ID, closePanel);
    open.value = true;
  }

  function closePanel() {
    releasePanel(PANEL_ID);
    open.value = false;
  }

  /** 切投影会重建内核，预检结果图层需要重新挂上去 */
  watch(
    () => props.kernel,
    (kernel) => {
      if (!kernel) return;
      const { buffer, overlay } = rawLayers.value;
      if (buffer || overlay) drawResult(buffer, overlay);
      if (suggestionGeometry.value) drawSuggestionLayer(kernel, suggestionGeometry.value);
    }
  );

  onBeforeUnmount(() => {
    releasePanel(PANEL_ID);
    resetClient();
    if (copyTimer) {
      clearTimeout(copyTimer);
      copyTimer = 0;
    }
  });

  defineExpose({ runPreflight, clearResult, openPanel, closePanel, cancelRun });
</script>

<style scoped>
  .map-analysis {
    position: absolute;
    inset: 0;
    /* 只有抽屉与触发按钮接收事件；层级高于视图模式与引导条 */
    pointer-events: none;
    z-index: 33;
  }

  .is-top-left {
    top: 16px;
    left: 16px;
  }

  .is-top-right {
    top: 16px;
    right: 16px;
  }

  .is-bottom-left {
    bottom: 16px;
    left: 16px;
  }

  .is-bottom-right {
    bottom: 16px;
    right: 16px;
  }

  .analysis-trigger {
    position: absolute;
    padding: 6px 12px;
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    background: #ffffff;
    font-size: 12px;
    color: #334155;
    cursor: pointer;
    box-shadow: 0 4px 12px rgba(15, 23, 42, 0.12);
    pointer-events: auto;
  }

  .analysis-panel {
    position: absolute;
    top: 16px;
    right: 60px;
    bottom: 16px;
    width: min(340px, calc(100vw - 76px));
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 14px;
    border: 1px solid #e2e8f0;
    border-radius: 14px;
    background: #ffffff;
    box-shadow: 0 12px 36px rgba(15, 23, 42, 0.18);
    overflow-y: auto;
    pointer-events: auto;
    scrollbar-width: thin;
  }

  .panel-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .panel-title {
    font-size: 13px;
    font-weight: 600;
    color: #0f172a;
  }

  .icon-btn {
    padding: 0 2px;
    border: none;
    background: transparent;
    font-size: 15px;
    line-height: 1;
    color: #94a3b8;
    cursor: pointer;
  }

  .chain {
    margin: 0;
    font-size: 11px;
    line-height: 16px;
    color: #94a3b8;
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .field-label {
    font-size: 11px;
    color: #64748b;
  }

  .target {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    padding: 5px 8px;
    border-radius: 6px;
    background: #f8fafc;
    font-size: 12px;
    color: #0f172a;
  }

  .target-name {
    font-weight: 600;
  }

  .muted {
    font-size: 11px;
    color: #94a3b8;
  }

  .layers {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 4px 8px;
  }

  .layer-option {
    display: flex;
    align-items: center;
    gap: 5px;
    font-size: 12px;
    color: #334155;
    cursor: pointer;
  }

  .layer-option input {
    margin: 0;
    accent-color: #0fdc78;
  }

  .layer-option input:disabled {
    cursor: not-allowed;
  }

  .switch-line {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 12px;
    color: #334155;
    cursor: pointer;
  }

  .switch-line input {
    margin: 0;
    accent-color: #0fdc78;
  }

  .safety-row {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 2px;
  }

  .safety-row select {
    padding: 3px 6px;
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    background: #ffffff;
    font-size: 12px;
    color: #334155;
  }

  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .btn {
    flex: 1 1 0;
    padding: 6px 8px;
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    background: #f8fafc;
    font-size: 12px;
    color: #334155;
    cursor: pointer;
  }

  .btn:hover:not(:disabled) {
    background: #f1f5f9;
  }

  .btn:disabled {
    color: #cbd5e1;
    cursor: not-allowed;
  }

  .btn.primary {
    border-color: #0fdc78;
    background: #f0fdf4;
    color: #047857;
    font-weight: 600;
  }

  .hint {
    margin: 0;
    font-size: 11px;
    line-height: 16px;
    color: #94a3b8;
  }

  .error {
    margin: 0;
    font-size: 11px;
    line-height: 16px;
    color: #dc2626;
  }

  .conclusion {
    padding: 8px 10px;
    border-left: 3px solid #94a3b8;
    border-radius: 8px;
    background: #f8fafc;
  }

  .conclusion.is-prohibited {
    border-left-color: #dc2626;
    background: #fef2f2;
  }

  .conclusion.is-restricted {
    border-left-color: #ea580c;
    background: #fff7ed;
  }

  .conclusion.is-attention {
    border-left-color: #d97706;
    background: #fffbeb;
  }

  .conclusion.is-pass {
    border-left-color: #16a34a;
    background: #f0fdf4;
  }

  .conclusion-head {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }

  .level-badge {
    padding: 1px 6px;
    border-radius: 999px;
    background: rgba(15, 23, 42, 0.08);
    font-size: 10px;
    line-height: 15px;
    color: #334155;
    white-space: nowrap;
  }

  .conclusion.is-prohibited .level-badge {
    background: #fee2e2;
    color: #b91c1c;
  }

  .conclusion.is-restricted .level-badge {
    background: #ffedd5;
    color: #c2410c;
  }

  .conclusion.is-attention .level-badge {
    background: #fef3c7;
    color: #92400e;
  }

  .conclusion.is-pass .level-badge {
    background: #dcfce7;
    color: #166534;
  }

  .conclusion-title {
    font-size: 12px;
    font-weight: 600;
    color: #0f172a;
  }

  .conclusion-summary {
    margin: 4px 0 0;
    font-size: 11px;
    line-height: 16px;
    color: #475569;
  }

  .meta {
    margin: 0;
    padding: 6px 8px;
    border-radius: 6px;
    background: #f8fafc;
    font-size: 11px;
    color: #475569;
  }

  .meta div {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    padding: 1px 0;
  }

  .meta dt {
    color: #64748b;
  }

  .meta dd {
    margin: 0;
    font-variant-numeric: tabular-nums;
  }

  .score {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px;
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    background: #ffffff;
  }

  .score-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .score-title {
    font-size: 12px;
    font-weight: 600;
    color: #0f172a;
  }

  .score-select {
    padding: 2px 4px;
    border: 1px solid #cbd5e1;
    border-radius: 6px;
    background: #f8fafc;
    font-size: 11px;
    color: #334155;
  }

  .score-main {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 4px;
  }

  .score-value {
    font-size: 20px;
    line-height: 24px;
    font-weight: 600;
    color: #0f172a;
    font-variant-numeric: tabular-nums;
  }

  .score-unit {
    font-size: 11px;
    color: #94a3b8;
  }

  .score-grade {
    padding: 1px 6px;
    border-radius: 999px;
    font-size: 10px;
    line-height: 15px;
    font-weight: 600;
  }

  .score-grade.is-good {
    background: #dcfce7;
    color: #166534;
  }

  .score-grade.is-attention {
    background: #fef3c7;
    color: #92400e;
  }

  .score-grade.is-warn {
    background: #ffedd5;
    color: #c2410c;
  }

  .score-grade.is-bad {
    background: #fee2e2;
    color: #b91c1c;
  }

  .score-template {
    margin-left: auto;
    font-size: 10px;
    color: #94a3b8;
  }

  .score-factors {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .score-factor {
    display: grid;
    grid-template-columns: 82px 1fr 36px;
    align-items: center;
    gap: 6px;
    font-size: 10.5px;
    color: #475569;
  }

  .factor-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .factor-track {
    height: 5px;
    border-radius: 3px;
    background: #e2e8f0;
    overflow: hidden;
  }

  .factor-track i {
    display: block;
    height: 100%;
    border-radius: 3px;
    background: #f59e0b;
  }

  .factor-deduct {
    text-align: right;
    font-variant-numeric: tabular-nums;
    color: #64748b;
  }

  .score-summary {
    margin: 0;
    font-size: 10.5px;
    line-height: 15px;
    color: #64748b;
  }

  .table {
    display: flex;
    flex-direction: column;
    font-size: 11px;
    color: #334155;
  }

  .table-row {
    display: grid;
    grid-template-columns: 1fr auto 78px;
    align-items: center;
    gap: 8px;
    padding: 3px 0;
    border-top: 1px solid #f1f5f9;
  }

  .table-row.head {
    border-top: none;
    color: #94a3b8;
  }

  .cell-key {
    display: flex;
    align-items: center;
    gap: 4px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .dot {
    flex: 0 0 auto;
    display: inline-block;
    width: 8px;
    height: 8px;
    border-radius: 50%;
  }

  .cell-area {
    font-variant-numeric: tabular-nums;
    color: #0f172a;
  }

  .cell-percent {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 4px;
    height: 16px;
  }

  .cell-percent .bar {
    position: absolute;
    left: 0;
    height: 6px;
    border-radius: 3px;
    background: rgba(148, 163, 184, 0.35);
  }

  .cell-percent em {
    position: relative;
    font-style: normal;
    font-variant-numeric: tabular-nums;
    color: #64748b;
  }

  .note {
    margin: 0;
    font-size: 10.5px;
    line-height: 15px;
    color: #94a3b8;
  }

  .avoid {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px;
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    background: #ffffff;
  }

  .avoid-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .avoid-title {
    font-size: 12px;
    font-weight: 600;
    color: #0f172a;
  }

  .avoid-head .btn {
    flex: 0 0 auto;
    padding: 4px 8px;
  }

  .avoid-cats {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 10px;
  }

  .avoid-check {
    display: flex;
    align-items: center;
    gap: 4px;
    font-size: 11px;
    color: #475569;
    cursor: pointer;
  }

  .avoid-check input {
    margin: 0;
    accent-color: #059669;
  }

  .avoid-status {
    margin: 0;
    padding: 5px 8px;
    border-left: 3px solid #94a3b8;
    border-radius: 6px;
    font-size: 11px;
    line-height: 16px;
  }

  .avoid-status.is-good {
    border-left-color: #16a34a;
    background: #f0fdf4;
    color: #166534;
  }

  .avoid-status.is-attention {
    border-left-color: #d97706;
    background: #fffbeb;
    color: #92400e;
  }

  .avoid-status.is-warn {
    border-left-color: #ea580c;
    background: #fff7ed;
    color: #c2410c;
  }

  .avoid-status.is-bad {
    border-left-color: #dc2626;
    background: #fef2f2;
    color: #b91c1c;
  }

  .avoid-meta {
    margin: 0;
    padding: 6px 8px;
    border-radius: 6px;
    background: #f8fafc;
    font-size: 11px;
    color: #475569;
  }

  .avoid-meta div {
    display: flex;
    justify-content: space-between;
    gap: 8px;
    padding: 1px 0;
  }

  .avoid-meta dt {
    flex: 0 0 auto;
    color: #64748b;
  }

  .avoid-meta dd {
    margin: 0;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }

  .avoid-note {
    margin: 0;
    font-size: 10.5px;
    line-height: 15px;
    color: #059669;
  }

  .scenario {
    padding: 6px 8px;
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    background: #ffffff;
  }

  .scenario-summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    cursor: pointer;
    font-size: 12px;
    font-weight: 600;
    color: #334155;
  }

  .scenario-key {
    padding: 1px 6px;
    border-radius: 999px;
    background: #fef3c7;
    font-size: 10px;
    font-weight: 500;
    color: #92400e;
  }

  .scenario-body {
    display: flex;
    flex-direction: column;
    gap: 5px;
    margin-top: 6px;
  }

  .scenario-base {
    margin: 0;
    font-size: 11px;
    color: #475569;
  }

  .scenario-sub {
    margin: 2px 0 0;
    font-size: 10.5px;
    font-weight: 600;
    color: #64748b;
  }

  .scenario-list {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .scenario-item {
    padding: 5px 6px;
    border-radius: 6px;
    background: #f8fafc;
    font-size: 11px;
  }

  .scenario-line {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    color: #0f172a;
  }

  .scenario-delta {
    flex: 0 0 auto;
    font-size: 10.5px;
    font-variant-numeric: tabular-nums;
  }

  .scenario-delta.is-up {
    color: #15803d;
  }

  .scenario-delta.is-down {
    color: #b91c1c;
  }

  .scenario-meta {
    margin: 2px 0 0;
    line-height: 15px;
    color: #64748b;
  }

  .scenario-critical {
    display: inline-block;
    margin-left: 2px;
    padding: 0 4px;
    border-radius: 4px;
    background: #fef3c7;
    font-size: 10px;
    color: #92400e;
  }

  .scenario-templates {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  .scenario-chip {
    padding: 2px 6px;
    border: 1px solid #e2e8f0;
    border-radius: 999px;
    background: #f8fafc;
    font-size: 10.5px;
    color: #475569;
  }

  .scenario-chip.is-active {
    border-color: #86efac;
    background: #f0fdf4;
    color: #166534;
    font-weight: 600;
  }

  .scenario-summary-text {
    margin: 2px 0 0;
    font-size: 10.5px;
    line-height: 15px;
    color: #64748b;
  }

  .brief {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 8px;
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    background: #f8fafc;
  }

  .brief-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .brief-title {
    font-size: 12px;
    font-weight: 600;
    color: #0f172a;
  }

  .brief-text {
    margin: 0;
    overflow-x: auto;
    white-space: pre-wrap;
    word-break: break-word;
    font-family: inherit;
    font-size: 11px;
    line-height: 17px;
    color: #334155;
  }

  .evidence {
    padding: 6px 8px;
    border: 1px solid #e2e8f0;
    border-radius: 8px;
    background: #ffffff;
  }

  .evidence-summary {
    cursor: pointer;
    font-size: 12px;
    font-weight: 600;
    color: #334155;
  }

  .evidence-list {
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin: 6px 0 0;
    padding-left: 16px;
    font-size: 11px;
    color: #475569;
  }

  .evidence-item {
    line-height: 16px;
  }

  .evidence-head {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px;
  }

  .evidence-name {
    font-size: 12px;
    color: #0f172a;
  }

  .evidence-code {
    padding: 0 4px;
    border-radius: 4px;
    background: #f1f5f9;
    font-size: 10px;
    color: #64748b;
  }

  .evidence-message {
    margin: 2px 0 0;
    color: #334155;
  }

  .evidence-meta {
    margin: 2px 0 0;
    color: #94a3b8;
  }

  .evidence-item.is-prohibited .level-badge {
    background: #fee2e2;
    color: #b91c1c;
  }

  .evidence-item.is-restricted .level-badge {
    background: #ffedd5;
    color: #c2410c;
  }

  .evidence-item.is-attention .level-badge {
    background: #fef3c7;
    color: #92400e;
  }

  .disclaimer {
    margin: 0;
    padding: 5px 8px;
    border: 1px solid #fde68a;
    border-radius: 6px;
    background: #fffbeb;
    font-size: 10.5px;
    line-height: 15px;
    color: #92400e;
  }

  .compare {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px;
    border: 1px solid #cbd5e1;
    border-radius: 8px;
    background: #f8fafc;
  }

  .compare-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .compare-title {
    font-size: 12px;
    font-weight: 600;
    color: #0f172a;
  }

  .link-btn {
    padding: 0;
    border: none;
    background: transparent;
    font-size: 11px;
    color: #64748b;
    cursor: pointer;
    text-decoration: underline;
  }

  .compare-names {
    display: flex;
    flex-direction: column;
    gap: 2px;
    font-size: 10.5px;
    color: #64748b;
  }

  .compare-table {
    display: flex;
    flex-direction: column;
    font-size: 10.5px;
    color: #334155;
  }

  .compare-row {
    display: grid;
    grid-template-columns: 1fr 88px 88px;
    align-items: center;
    gap: 4px;
    padding: 2px 0;
  }

  .compare-row.head {
    color: #94a3b8;
  }

  .compare-row + .compare-row {
    border-top: 1px solid #e2e8f0;
  }

  .compare-metric {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .compare-cell {
    padding: 1px 4px;
    border-radius: 4px;
    font-variant-numeric: tabular-nums;
    color: #475569;
    text-align: right;
  }

  .compare-cell.is-better {
    background: #dcfce7;
    color: #166534;
    font-weight: 600;
  }

  .compare-summary {
    margin: 0;
    padding-top: 4px;
    border-top: 1px solid #e2e8f0;
    font-size: 11px;
    line-height: 16px;
    color: #0f172a;
  }

  /* 1024 以下让出右侧技术档案标签槽位，与页面右侧图层卡对齐 */
  @media (max-width: 1024px) and (min-width: 641px) {
    .analysis-panel {
      right: 56px;
      width: min(320px, calc(100vw - 72px));
    }
  }

  /* 手机宽度：预检面板改为底部抽屉，避免遮挡整屏地图 */
  @media (max-width: 640px) {
    .analysis-panel {
      top: auto;
      left: 8px;
      right: 8px;
      bottom: 8px;
      width: auto;
      max-height: 72vh;
      border-radius: 14px;
    }
  }
</style>
