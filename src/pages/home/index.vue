<template>
  <div class="solar-page">
    <!-- 3D 画布挂载点 -->
    <div ref="containerRef" class="solar-stage"></div>

    <!-- 顶部标题 -->
    <header class="solar-header">
      <h1 class="solar-title">太阳系</h1>
      <p class="solar-subtitle">SOLAR SYSTEM · 点击行星进入对应页面</p>
    </header>

    <!-- 左上控制条：纯 DOM 控件，通过 watch 把值下发给 3D 场景（不直接操作 Three 对象） -->
    <div class="solar-controls">
      <button class="ctrl-btn" :class="{ active: !paused }" @click="togglePause">
        {{ paused ? '继续' : '暂停' }}
      </button>
      <div class="ctrl-speed">
        <span class="ctrl-label">速度</span>
        <!-- v-model 双向绑定 speed，再由 watch(speed) 调到 SolarSystem.setTimeScale -->
        <input
          v-model.number="speed"
          type="range"
          :min="timeScaleRange.min"
          :max="timeScaleRange.max"
          step="0.1"
        />
        <span class="ctrl-value">{{ speed.toFixed(1) }}×</span>
      </div>
      <button class="ctrl-btn" :class="{ active: orbitsVisible }" @click="toggleOrbits">轨道线</button>
      <button class="ctrl-btn" @click="resetView">重置视角</button>
    </div>

    <!-- hover 信息卡：跟随行星的屏幕投影位置 -->
    <!-- 数据全部来自 data/planets.js：文案用 description，参数用 real，跳转提示用 page -->
    <div
      v-if="hovered && !loading"
      class="planet-tip"
      :class="{ 'is-disabled': !hovered.page }"
      :style="tipStyle"
    >
      <div class="tip-head">
        <span class="tip-name">{{ hovered.name }}</span>
        <span class="tip-en">{{ hovered.enName }}</span>
      </div>
      <p class="tip-desc">{{ hovered.description }}</p>
      <ul class="tip-meta">
        <li><span>直径</span>{{ hovered.real.radius }} km</li>
        <li><span>公转</span>{{ formatPeriod(hovered.real.period) }}</li>
        <li><span>自转</span>{{ formatRotation(hovered.real.rotation) }}</li>
        <li><span>卫星</span>{{ hovered.real.moons }} 颗</li>
      </ul>
      <div class="tip-page">
        {{ hovered.page ? `→ ${hovered.page.title} · ${hovered.page.desc}` : '敬请期待' }}
      </div>
    </div>

    <!-- 加载进度：progress 来自贴图预加载的回调（0~1），贴图未齐前不显示 3D 内容 -->
    <div v-if="loading" class="solar-loading">
      <div class="loading-ring"></div>
      <p>正在构建太阳系 {{ Math.round(progress * 100) }}%</p>
    </div>

    <!-- 初始化失败提示：只有连 WebGL2 后端都起不来时才会出现 -->
    <div v-if="errorMessage" class="solar-error">{{ errorMessage }}</div>

    <!-- 底部说明：backend 由 SolarSystem 初始化后回报（webgpu / webgl） -->
    <footer class="solar-footer">
      <span class="backend-tag" :class="backend === 'webgpu' ? 'is-gpu' : 'is-gl'">
        {{ backend === 'webgpu' ? 'WebGPU' : 'WebGL 兼容模式' }}
      </span>
      <span>行星纹理：Solar System Scope（CC BY 4.0）</span>
    </footer>
  </div>
</template>

<script setup name="home">
  import { ref, reactive, shallowRef, computed, onMounted, onBeforeUnmount, watch } from 'vue';
  import { useRouter } from 'vue-router';
  import { SolarSystem } from './common/classes/SolarSystem.js';
  import { CONFIG } from './common/config.js';
  import useTransitionStore from '@/store/transition.js';

  // ===== 本页职责与数据流 =====
  // 页面只做 DOM 层：挂载 3D 容器、渲染 UI 与信息卡、把交互转成路由跳转，脏活都在 common/ 里。
  // 1. 下行：滑块/按钮 --watch--> SolarSystem 的 setTimeScale / setPaused / setOrbitsVisible
  // 2. 上行：SolarSystem 每帧回调 onHoverChange / onHoverMove --> 组件响应式状态 --> 模板（信息卡位置）
  // 3. 跳转：点击行星 --> handleSelect --> 3D 放大 + pinia 遮罩 --> 延时 router.push（遮罩在 app.vue 淡出）

  const router = useRouter();
  const transitionStore = useTransitionStore();

  const containerRef = ref(null);
  // 3D 实例不需要响应式代理，用 shallowRef
  // （Vue 的深层 reactive 会递归代理 Three 的对象/矩阵，既慢又容易破坏内部状态）
  const system = shallowRef(null);
  const loading = ref(true);
  const progress = ref(0);
  const errorMessage = ref('');
  const backend = ref('webgpu');

  const hovered = ref(null);
  const paused = ref(false);
  const speed = ref(CONFIG.timeScale.default);
  const orbitsVisible = ref(true);
  const timeScaleRange = CONFIG.timeScale;

  // 行星在屏幕上的位置（由 3D 循环每帧回传）
  // 来源是 Vector3.project(camera)：世界坐标 → NDC → 屏幕像素，用来让 DOM 信息卡跟着行星走
  const tipPosition = reactive({ x: 0, y: 0 });
  let pushTimer = null;

  // 信息卡放在行星侧边，靠近窗口边缘时自动翻转
  // 用 transform 而不是 left/top：transform 走合成层，60fps 每帧更新也不会触发重排
  const tipStyle = computed(() => {
    const flipX = tipPosition.x > window.innerWidth - 340;
    const flipY = tipPosition.y < 190;
    const offsetX = flipX ? -300 : 26;
    const offsetY = flipY ? 0 : -140;
    return { transform: `translate3d(${tipPosition.x + offsetX}px, ${tipPosition.y + offsetY}px, 0)` };
  });

  // 公转周期：小于 400 天用天，否则折算成年
  function formatPeriod(days) {
    if (!days) return '—';
    return days < 400 ? `${days.toFixed(1)} 天` : `${(days / 365.25).toFixed(2)} 年`;
  }

  // 自转周期：小于 2 天用小时，负值标注逆行
  function formatRotation(days) {
    if (!days) return '—';
    const abs = Math.abs(days);
    const text = abs < 2 ? `${(abs * 24).toFixed(1)} 小时` : `${abs.toFixed(1)} 天`;
    return days < 0 ? `${text}（逆行）` : text;
  }

  function togglePause() {
    paused.value = !paused.value;
  }

  function toggleOrbits() {
    orbitsVisible.value = !orbitsVisible.value;
  }

  function resetView() {
    system.value?.resetView();
  }

  /** 点击行星：先放大行星、亮起全屏遮罩，再跳转 */
  function handleSelect(planet) {
    if (!planet?.data.page || !system.value) return;

    // 3D 侧负责行星放大 + 泛光提升；DOM 侧负责全屏遮罩，两边用同一时间轴衔接
    system.value.warpTo(planet);
    transitionStore.start({ color: planet.data.themeColor });

    // 等放大动画铺满视口再切路由，避免用户看到「空场景」
    pushTimer = window.setTimeout(() => {
      router.push(planet.data.page.path);
    }, CONFIG.transition.pushDelay);
  }

  watch(speed, (value) => system.value?.setTimeScale(value));
  watch(paused, (value) => system.value?.setPaused(value));
  watch(orbitsVisible, (value) => system.value?.setOrbitsVisible(value));

  onMounted(async () => {
    if (!containerRef.value) return;

    system.value = new SolarSystem(containerRef.value, {
      onProgress: (ratio) => {
        progress.value = ratio;
      },
      onHoverChange: (data) => {
        hovered.value = data;
      },
      onHoverMove: (position) => {
        tipPosition.x = position.x;
        tipPosition.y = position.y;
      },
      onSelect: handleSelect,
    });

    try {
      // init 内部会 await renderer.init()（等待 WebGPU 设备）并预加载贴图，因此是异步的；
      // 失败时说明连 WebGL2 后端都不可用，直接给降级提示
      await system.value.init();
      backend.value = system.value.backend;
    } catch (error) {
      console.error('[solar] 太阳系初始化失败', error);
      errorMessage.value = '当前浏览器无法初始化 WebGPU / WebGL2，请使用 Chrome 或 Edge 113+ 访问。';
    } finally {
      loading.value = false;
    }
  });

  onBeforeUnmount(() => {
    window.clearTimeout(pushTimer);
    // 知识点：离开页面必须 dispose，否则 WebGPU 设备 / 显存会一直占着不释放
    system.value?.dispose();
    system.value = null;
  });
</script>

<style lang="scss" scoped>
  .solar-page {
    position: relative;
    width: 100%;
    height: 100%;
    overflow: hidden;
    background: #04060f;
    color: #e8eefc;
    user-select: none;
  }

  .solar-stage {
    position: absolute;
    inset: 0;
  }

  .solar-header {
    position: absolute;
    top: 28px;
    left: 36px;
    pointer-events: none;

    .solar-title {
      font-size: 28px;
      font-weight: 600;
      letter-spacing: 8px;
      color: #f4f8ff;
      text-shadow: 0 0 18px rgba(120, 180, 255, 0.55);
    }

    .solar-subtitle {
      margin-top: 6px;
      font-size: 12px;
      letter-spacing: 2px;
      color: rgba(180, 205, 240, 0.65);
    }
  }

  .solar-controls {
    position: absolute;
    left: 36px;
    bottom: 62px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
    max-width: calc(100% - 72px);
  }

  .ctrl-btn {
    padding: 7px 16px;
    font-size: 12px;
    letter-spacing: 1px;
    color: rgba(200, 220, 250, 0.8);
    background: rgba(20, 32, 54, 0.55);
    border: 1px solid rgba(110, 155, 220, 0.28);
    border-radius: 18px;
    cursor: pointer;
    backdrop-filter: blur(6px);
    transition: all 0.25s ease;

    &:hover {
      color: #fff;
      border-color: rgba(130, 190, 255, 0.65);
      background: rgba(30, 52, 86, 0.8);
    }

    &.active {
      color: #cfe6ff;
      border-color: rgba(130, 190, 255, 0.55);
      box-shadow: 0 0 12px rgba(90, 160, 255, 0.35);
    }
  }

  .ctrl-speed {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 6px 12px;
    background: rgba(20, 32, 54, 0.55);
    border: 1px solid rgba(110, 155, 220, 0.28);
    border-radius: 18px;
    backdrop-filter: blur(6px);

    .ctrl-label {
      font-size: 12px;
      color: rgba(180, 205, 240, 0.7);
    }

    input[type='range'] {
      width: 90px;
      height: 3px;
      appearance: none;
      border-radius: 2px;
      background: linear-gradient(90deg, rgba(120, 190, 255, 0.9), rgba(120, 190, 255, 0.2));
      outline: none;
      cursor: pointer;
    }

    .ctrl-value {
      width: 34px;
      font-size: 12px;
      color: #9fc7ff;
    }
  }

  .planet-tip {
    position: absolute;
    top: 0;
    left: 0;
    width: 280px;
    padding: 16px 18px;
    background: rgba(10, 18, 32, 0.82);
    border: 1px solid rgba(110, 165, 235, 0.35);
    border-radius: 12px;
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.5);
    backdrop-filter: blur(10px);
    pointer-events: none;
    will-change: transform;

    &.is-disabled {
      border-color: rgba(140, 150, 170, 0.35);
      opacity: 0.92;
    }

    .tip-head {
      display: flex;
      align-items: baseline;
      gap: 8px;
      margin-bottom: 8px;
    }

    .tip-name {
      font-size: 18px;
      font-weight: 600;
      color: #fff;
    }

    .tip-en {
      font-size: 11px;
      letter-spacing: 1px;
      color: rgba(150, 185, 230, 0.75);
    }

    .tip-desc {
      font-size: 12px;
      line-height: 1.7;
      color: rgba(200, 218, 242, 0.85);
    }

    .tip-meta {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px 10px;
      margin: 12px 0 10px;
      font-size: 12px;
      color: rgba(210, 226, 248, 0.9);

      span {
        margin-right: 6px;
        color: rgba(140, 172, 214, 0.75);
      }
    }

    .tip-page {
      padding-top: 10px;
      font-size: 12px;
      color: #7fc0ff;
      border-top: 1px solid rgba(110, 155, 220, 0.22);
    }

    &.is-disabled .tip-page {
      color: rgba(150, 165, 190, 0.8);
    }
  }

  .solar-loading {
    position: absolute;
    inset: 0;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 18px;
    background: radial-gradient(circle at 50% 50%, #0a1224 0%, #04060f 70%);
    font-size: 13px;
    letter-spacing: 2px;
    color: rgba(170, 200, 240, 0.8);

    .loading-ring {
      width: 46px;
      height: 46px;
      border: 2px solid rgba(110, 165, 235, 0.2);
      border-top-color: #6fb6ff;
      border-radius: 50%;
      animation: solar-spin 1s linear infinite;
    }
  }

  .solar-error {
    position: absolute;
    top: 50%;
    left: 50%;
    max-width: 420px;
    padding: 20px 24px;
    font-size: 13px;
    line-height: 1.8;
    text-align: center;
    color: #ffd9d9;
    background: rgba(60, 18, 18, 0.85);
    border: 1px solid rgba(255, 120, 120, 0.4);
    border-radius: 12px;
    transform: translate(-50%, -50%);
  }

  .solar-footer {
    position: absolute;
    right: 36px;
    bottom: 24px;
    display: flex;
    align-items: center;
    gap: 12px;
    font-size: 11px;
    color: rgba(150, 175, 210, 0.55);
    pointer-events: none;

    .backend-tag {
      padding: 3px 10px;
      border-radius: 10px;
      font-size: 11px;
      letter-spacing: 1px;
    }

    .is-gpu {
      color: #8fe3c4;
      background: rgba(30, 90, 70, 0.6);
      border: 1px solid rgba(120, 230, 190, 0.4);
    }

    .is-gl {
      color: #ffd79a;
      background: rgba(90, 70, 30, 0.6);
      border: 1px solid rgba(230, 190, 120, 0.4);
    }
  }

  @keyframes solar-spin {
    to {
      transform: rotate(360deg);
    }
  }
</style>

<style lang="scss">
  /* 画布由 JS 动态插入，不能用 scoped */
  .solar-canvas {
    display: block;
    touch-action: none;
  }
</style>
