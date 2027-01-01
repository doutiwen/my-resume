<template>
  <div class="world">
    <div ref="canvasHost" class="world__canvas" aria-hidden="true"></div>

    <aside v-if="webglOk" class="world__hud">
      <p class="world__kicker">RESUME WORLD</p>
      <p class="world__current">
        <span>{{ currentLabel }}</span>
        <span v-if="tourActive" class="world__tour">
          自动漫游 {{ tourIndex + 1 }} / {{ navStops.length }}
        </span>
      </p>

      <div class="world__row">
        <button
          type="button"
          class="world__btn"
          :class="{ 'is-on': cameraMode === 'overview' }"
          @click="showOverview"
        >
          总览
        </button>
        <button type="button" class="world__btn" :disabled="!canPrev" @click="step(-1)">
          上一站
        </button>
        <button type="button" class="world__btn" :disabled="!canNext" @click="step(1)">
          下一站
        </button>
        <button
          type="button"
          class="world__btn"
          :class="{ 'is-on': tourActive }"
          :disabled="!navStops.length"
          :aria-pressed="tourActive"
          @click="toggleTour"
        >
          {{ tourActive ? '停止漫游' : '一键漫游' }}
        </button>
      </div>

      <div class="world__stops">
        <button
          v-for="stop in navStops"
          :key="stop.id"
          type="button"
          class="world__btn"
          :class="{ 'is-on': cameraMode !== 'overview' && activeId === stop.id }"
          @click="focusSpot(stop.id)"
        >
          {{ stop.navLabel }}
        </button>
      </div>

      <div class="world__row">
        <button type="button" class="world__btn" @click="printResume">打印简历</button>
        <RouterLink class="world__btn" to="/resume/print">打印预览</RouterLink>
        <span class="world__hint">← → 切换 · Esc 总览</span>
      </div>
    </aside>

    <div v-else class="world__fallback">
      <p>3D 场景初始化失败。</p>
      <RouterLink to="/resume/print">打开打印简历</RouterLink>
    </div>
  </div>
</template>

<script setup>
  import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
  import { TimelineScene } from '../three/TimelineScene';
  import { resume, world } from '../data/resume';
  import { ACTION, NAV_STOP_KINDS } from '../contracts/interactionActions';
  import { useResumeTour } from '../composables/useResumeTour';

  const canvasHost = ref(null);
  const webglOk = ref(true);
  const cameraMode = ref('overview');

  // 仅把场景已落地的站点加入 HUD 导航
  const AVAILABLE_KINDS = new Set(NAV_STOP_KINDS);
  const navStops = world.stops.filter((stop) => AVAILABLE_KINDS.has(stop.kind));

  const activeId = ref(world.initialFocus ?? navStops.at(-1)?.id ?? '');
  const activeIndex = computed(() => navStops.findIndex((stop) => stop.id === activeId.value));
  const canPrev = computed(() => activeIndex.value > 0);
  const canNext = computed(
    () => activeIndex.value >= 0 && activeIndex.value < navStops.length - 1,
  );

  const currentLabel = computed(() => {
    if (cameraMode.value === 'overview') return '总览';
    return navStops.find((stop) => stop.id === activeId.value)?.label ?? '';
  });

  let scene = null;
  let pointerDom = null;

  // 场景聚焦只更新 UI 与镜头；是否中止漫游由外层入口决定
  const focusSceneSpot = (id) => {
    if (!scene) return;
    activeId.value = id;
    cameraMode.value = 'dock';
    scene.focusSpot(id);
  };

  const {
    active: tourActive,
    index: tourIndex,
    toggle: toggleTour,
    stop: stopTour,
  } = useResumeTour({
    getScene: () => scene,
    stops: navStops,
    focusStop: focusSceneSpot,
  });

  // 手动聚焦会中止一键漫游
  const focusSpot = (id) => {
    if (!scene) return;
    stopTour();
    focusSceneSpot(id);
  };

  const step = (direction) => {
    const index = activeIndex.value;
    if (index < 0) {
      if (navStops.length) focusSpot(navStops[0].id);
      return;
    }
    const next = Math.min(navStops.length - 1, Math.max(0, index + direction));
    if (next !== index) focusSpot(navStops[next].id);
  };

  const showOverview = () => {
    stopTour();
    if (!scene) return;
    cameraMode.value = 'overview';
    scene.setCameraMode('overview');
  };

  const printResume = async () => {
    stopTour();
    if (document.fonts?.ready) await document.fonts.ready;
    window.print();
  };

  const onBeforePrint = () => {
    stopTour();
    scene?.stop();
  };
  const onAfterPrint = () => scene?.start();

  // 键盘：左右切站，Esc 回总览
  const onKeydown = (event) => {
    if (!scene) return;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      step(-1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      step(1);
    } else if (event.key === 'Escape') {
      showOverview();
    }
  };

  // 点击画布（包括能力切换、证据跳转等场景内交互）时中止自动漫游
  const onCanvasPointerDown = () => {
    if (tourActive.value) stopTour();
  };

  onMounted(async () => {
    await nextTick();
    if (!canvasHost.value) return;

    try {
      scene = new TimelineScene(canvasHost.value, {
        resume,
        world,
        // 3D 内的交互动作交给页面处理：打印、外链、站点聚焦
        onPick: (hit) => {
          if (hit.action === ACTION.print) {
            printResume();
            return;
          }
          if (hit.action === ACTION.openLink && hit.url) {
            window.open(hit.url, '_blank', 'noopener,noreferrer');
            return;
          }
          if (hit.spotId) focusSpot(hit.spotId);
        },
      });
      // 首屏默认总览；支持 ?spot=entry / ?spot=capability 等直达某个站点
      const params = new URLSearchParams(window.location.search);
      const initialSpot = params.get('spot');
      if (initialSpot && navStops.some((stop) => stop.id === initialSpot)) {
        activeId.value = initialSpot;
        cameraMode.value = 'dock';
        scene.focusSpot(initialSpot, { animate: false });
      } else {
        scene.setCameraMode('overview', { animate: false });
      }
      scene.start();
    } catch (error) {
      console.warn('[ResumeWorld] 3D 场景初始化失败', error);
      scene = null;
      webglOk.value = false;
      return;
    }

    window.addEventListener('beforeprint', onBeforePrint);
    window.addEventListener('afterprint', onAfterPrint);
    window.addEventListener('keydown', onKeydown);

    pointerDom = canvasHost.value;
    pointerDom.addEventListener('pointerdown', onCanvasPointerDown);
  });

  onBeforeUnmount(() => {
    stopTour();
    window.removeEventListener('beforeprint', onBeforePrint);
    window.removeEventListener('afterprint', onAfterPrint);
    window.removeEventListener('keydown', onKeydown);
    pointerDom?.removeEventListener('pointerdown', onCanvasPointerDown);
    pointerDom = null;
    scene?.dispose();
    scene = null;
  });
</script>

<style scoped lang="scss">
  .world {
    position: relative;
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: #1d2430;
  }

  .world__canvas {
    position: absolute;
    inset: 0;

    :deep(canvas) {
      display: block;
      width: 100%;
      height: 100%;
    }
  }

  .world__hud {
    position: absolute;
    left: 24px;
    bottom: 24px;
    width: 340px;
    padding: 14px 16px;
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 12px;
    background: rgba(24, 26, 30, 0.72);
    backdrop-filter: blur(10px);
    color: #ece6da;
    font-size: 12px;
    line-height: 1.6;
  }

  .world__kicker {
    margin: 0 0 4px;
    font-family: var(--rp-font-mono, monospace);
    font-size: 10px;
    letter-spacing: 0.18em;
    color: #d9a15a;
  }

  .world__current {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    margin: 0 0 10px;
    font-size: 15px;
    font-weight: 600;
    color: #f3d9b3;
  }

  .world__tour {
    font-family: var(--rp-font-mono, monospace);
    font-size: 10px;
    font-weight: 400;
    letter-spacing: 0.02em;
    color: #d9a15a;
    white-space: nowrap;
  }

  .world__row {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-top: 10px;
  }

  .world__stops {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 8px;
    margin-top: 10px;
  }

  .world__hint {
    margin-left: auto;
    font-family: var(--rp-font-mono, monospace);
    font-size: 10px;
    color: rgba(236, 230, 218, 0.45);
    white-space: nowrap;
  }

  .world__btn {
    display: inline-flex;
    align-items: center;
    min-height: 24px;
    padding: 2px 8px;
    border: 1px solid rgba(255, 255, 255, 0.16);
    border-radius: 5px;
    background: transparent;
    color: rgba(236, 230, 218, 0.72);
    font-family: inherit;
    font-size: 11px;
    cursor: pointer;

    &.is-on {
      border-color: #d9a15a;
      background: rgba(217, 161, 90, 0.18);
      color: #f3d9b3;
    }

    &:disabled {
      opacity: 0.35;
      cursor: default;
    }
  }

  .world__fallback {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 12px;
    color: #ece6da;

    a {
      color: #d9a15a;
      text-decoration: underline;
    }
  }
</style>
