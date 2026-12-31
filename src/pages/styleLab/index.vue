<route>
  {
    meta: {
      title: '0A 风格样张',
    },
  }
</route>

<template>
  <div class="style-lab">
    <div ref="canvasHost" class="style-lab__canvas"></div>

    <!-- 样张说明与调参面板：只服务 0A / 0B 验收，不进入正式页面 -->
    <aside class="style-lab__hud">
      <p class="hud-kicker">STYLE SPIKE · 0A + 0B + 0C</p>
      <h1 class="hud-title">黄昏侧光 · 站台与文字</h1>
      <p class="hud-desc">
        主线已站台化：8 段经历按时间落在轨道上，每站一块信息牌（短标签 SDF + 正文贴图）。
        总览看整条线路，到站把镜头送到牌前；站与站之间沿轨飞行。
      </p>

      <ul class="hud-swatches">
        <li v-for="item in swatches" :key="item.name">
          <i :style="{ background: item.color }"></i>
          <span>{{ item.name }}</span>
        </li>
      </ul>

      <div class="hud-row hud-row--wrap">
        <span class="hud-label">站台</span>
        <button
          v-for="option in stationOptions"
          :key="option.value"
          type="button"
          :class="['hud-step', { 'is-on': stationId === option.value }]"
          @click="changeStation(option.value)"
        >
          {{ option.label }}
        </button>
      </div>

      <div class="hud-row">
        <span class="hud-label">镜头</span>
        <button
          v-for="option in cameraOptions"
          :key="option.value"
          type="button"
          :class="['hud-step', { 'is-on': cameraMode === option.value }]"
          @click="changeCameraMode(option.value)"
        >
          {{ option.label }}
        </button>
        <button type="button" class="hud-step" @click="step(-1)">上一站</button>
        <button type="button" class="hud-step" @click="step(1)">下一站</button>
      </div>

      <div class="hud-row">
        <label class="hud-check">
          <input type="checkbox" :checked="rimEnabled" @change="toggleRim" />
          <span>边缘光</span>
        </label>
        <label class="hud-check">
          <input type="checkbox" :checked="fogEnabled" @change="toggleFog" />
          <span>雾</span>
        </label>
      </div>

      <div class="hud-row">
        <span class="hud-label">色阶</span>
        <button
          v-for="count in stepOptions"
          :key="count"
          type="button"
          :class="['hud-step', { 'is-on': steps === count }]"
          @click="changeSteps(count)"
        >
          {{ count }}
        </button>
      </div>

      <p class="hud-fps">FPS <b>{{ fps ?? '—' }}</b></p>
    </aside>
  </div>
</template>

<script setup name="styleLab">
  import { onBeforeUnmount, onMounted, ref } from 'vue';
  import { TimelineScene } from '../txtResume/common/three/TimelineScene';
  import { swatchList } from '../txtResume/common/three/style/palette';
  import { timelineAsc } from '../txtResume/common/data/resume';

  const canvasHost = ref(null);
  const swatches = swatchList;

  const fps = ref(null);
  const rimEnabled = ref(true);
  const fogEnabled = ref(true);
  const steps = ref(4);
  const stepOptions = [2, 3, 4, 5];

  // 站台切换：编号与顺序和 resume.js 的时间正序一致
  const typeLabels = { work: '工作', project: '项目', edu: '教育' };
  const stationOptions = timelineAsc.map((item) => ({
    value: item.id,
    label: `${item.start.slice(2, 7)} ${typeLabels[item.type] ?? ''}`,
  }));
  const stationId = ref('work-2021');

  const cameraMode = ref('overview');
  const cameraOptions = [
    { value: 'overview', label: '总览' },
    { value: 'dock', label: '到站' },
  ];

  let labScene = null;

  onMounted(() => {
    labScene = new TimelineScene(canvasHost.value, {
      onStats: ({ fps: value }) => {
        fps.value = value;
      },
    });
    labScene.start();

    // 支持用 URL 参数直接进入某个视角与站台，方便截图与分享：
    // /styleLab?view=dock&station=work-2021&snap=1（snap 表示不播运镜，直接落位）
    const params = new URLSearchParams(window.location.search);
    const snap = params.has('snap');
    const station = params.get('station');
    if (station && stationOptions.some((item) => item.value === station)) {
      stationId.value = station;
      labScene.focusStation(station, { animate: false, dock: false });
    }
    const view = params.get('view');
    if (view === 'overview' || view === 'dock') {
      cameraMode.value = view;
      labScene.setCameraMode(view, { animate: !snap });
    }
  });

  onBeforeUnmount(() => {
    labScene?.dispose();
    labScene = null;
  });

  const toggleRim = (event) => {
    rimEnabled.value = event.target.checked;
    labScene?.setRim(rimEnabled.value);
  };

  const toggleFog = (event) => {
    fogEnabled.value = event.target.checked;
    labScene?.setFog(fogEnabled.value);
  };

  const changeSteps = (count) => {
    steps.value = count;
    labScene?.setSteps(count);
  };

  const changeStation = (id) => {
    stationId.value = id;
    cameraMode.value = 'dock';
    labScene?.focusStation(id);
  };

  const changeCameraMode = (mode) => {
    cameraMode.value = mode;
    labScene?.setCameraMode(mode);
  };

  const step = (direction) => {
    cameraMode.value = 'dock';
    labScene?.stepStation(direction);
    // 换站后按钮高亮要跟上：等一帧再读场景里的当前站
    requestAnimationFrame(() => {
      if (labScene?.currentStationId) stationId.value = labScene.currentStationId;
    });
  };
</script>

<style scoped lang="scss">
  .style-lab {
    position: relative;
    width: 100%;
    height: 100vh;
    overflow: hidden;
    background: #1d2430;
  }

  .style-lab__canvas {
    position: absolute;
    inset: 0;

    :deep(canvas) {
      display: block;
      width: 100%;
      height: 100%;
    }
  }

  .style-lab__hud {
    position: absolute;
    left: 24px;
    bottom: 24px;
    width: 236px;
    padding: 14px 16px;
    border: 1px solid rgba(255, 255, 255, 0.12);
    border-radius: 12px;
    background: rgba(24, 26, 30, 0.72);
    backdrop-filter: blur(10px);
    color: #ece6da;
    font-size: 12px;
    line-height: 1.6;
    pointer-events: auto;
  }

  .hud-kicker {
    margin: 0 0 6px;
    font-family: var(--rp-font-mono, monospace);
    font-size: 10px;
    letter-spacing: 0.18em;
    color: #d9a15a;
  }

  .hud-title {
    margin: 0 0 8px;
    font-size: 16px;
    font-weight: 600;
    letter-spacing: 0.02em;
  }

  .hud-desc {
    margin: 0 0 14px;
    color: rgba(236, 230, 218, 0.62);
    font-size: 11px;
  }

  .hud-swatches {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: 6px;
    margin: 0 0 14px;
    padding: 0;
    list-style: none;

    li {
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 9px;
      color: rgba(236, 230, 218, 0.5);
    }

    i {
      display: block;
      height: 16px;
      border-radius: 4px;
      box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.12);
    }
  }

  .hud-row {
    display: flex;
    align-items: center;
    gap: 14px;
    margin-bottom: 10px;
  }

  // 站台按钮较多，允许换行
  .hud-row--wrap {
    flex-wrap: wrap;
    gap: 6px 8px;

    .hud-label {
      width: 100%;
    }
  }

  .hud-check {
    display: flex;
    align-items: center;
    gap: 6px;
    cursor: pointer;
    user-select: none;

    input {
      accent-color: #d9a15a;
    }
  }

  .hud-label {
    color: rgba(236, 230, 218, 0.55);
  }

  .hud-step {
    min-width: 26px;
    padding: 2px 0;
    border: 1px solid rgba(255, 255, 255, 0.16);
    border-radius: 5px;
    background: transparent;
    color: rgba(236, 230, 218, 0.72);
    font-size: 11px;
    cursor: pointer;

    &.is-on {
      border-color: #d9a15a;
      background: rgba(217, 161, 90, 0.18);
      color: #f3d9b3;
    }
  }

  .hud-fps {
    margin: 0;
    font-family: var(--rp-font-mono, monospace);
    font-size: 10px;
    letter-spacing: 0.1em;
    color: rgba(236, 230, 218, 0.45);

    b {
      color: #f3d9b3;
      font-weight: 600;
    }
  }

  @media (max-width: 720px) {
    .style-lab__hud {
      left: 14px;
      right: 14px;
      bottom: 14px;
      width: auto;
    }
  }
</style>
