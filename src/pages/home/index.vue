<template>
  <div class="solar-page">
    <!-- 3D 画布挂载点 -->
    <div ref="containerRef" class="solar-stage"></div>

    <!-- 站点页头：身份与入口；目录只列 DEMO，不出现天文学文案 -->
    <header class="site-header">
      <div class="site-identity">
        <div class="site-name-row">
          <span class="site-name">DTW</span>
          <span class="site-role">前端工程师</span>
        </div>
        <p class="site-tagline">7 个可交互项目 · 点击行星或目录进入</p>
      </div>
      <nav class="site-nav">
        <RouterLink class="site-link" to="/txtResume">简历</RouterLink>
        <button class="site-link" type="button" @click="toggleDirectory">
          {{ directoryOpen ? '收起目录' : '项目目录' }}
        </button>
      </nav>
    </header>

    <!-- 项目目录：行星色点作为视觉锚点，悬停联动对应行星 -->
    <nav v-if="directoryOpen" class="project-directory" aria-label="项目目录">
      <a
        v-for="project in projectEntries"
        :key="project.planetId"
        class="dir-item"
        :href="project.path"
        :style="{ '--planet-color': project.color }"
        @mouseenter="highlightProject(project.planetId)"
        @mouseleave="clearProjectHighlight"
        @focus="highlightProject(project.planetId)"
        @blur="clearProjectHighlight"
        @click="handleDirectoryClick($event, project)"
      >
        <span class="dir-dot"></span>
        <span class="dir-copy">
          <span class="dir-title">{{ project.title }}</span>
          <span class="dir-meta">{{ project.kind }} · {{ project.tags[0] }}</span>
        </span>
      </a>
    </nav>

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
    <!-- 展示文案来自 data/projects.js；planets.js 只提供 3D 定位与配色 -->
    <div v-if="hovered && !loading" class="planet-tip-anchor" :style="tipStyle">
      <div class="planet-tip" :class="{ 'is-disabled': !activeProject, 'is-below': tipBelow }">
        <template v-if="activeProject">
          <div class="tip-head">
            <span class="tip-name">{{ activeProject.title }}</span>
            <span class="tip-kind">{{ activeProject.kind }}</span>
          </div>
          <p class="tip-desc">{{ activeProject.desc }}</p>
          <div class="tip-tags">
            <span v-for="tag in activeProject.tags" :key="tag">{{ tag }}</span>
          </div>
          <ul class="tip-metrics">
            <li v-for="metric in activeProject.metrics" :key="metric">{{ metric }}</li>
          </ul>
          <div class="tip-page">
            <span>点击行星进入演示</span>
            <span class="tip-arrow">→</span>
          </div>
        </template>
        <template v-else>
          <div class="tip-head">
            <span class="tip-name">未开放</span>
            <span class="tip-kind">占位</span>
          </div>
          <p class="tip-desc">该行星暂未映射项目</p>
          <div class="tip-page">敬请期待</div>
        </template>
      </div>
    </div>

    <!-- 加载进度：progress 来自贴图预加载的回调（0~1），贴图未齐前不显示 3D 内容 -->
    <div v-if="loading" class="solar-loading">
      <div class="loading-ring"></div>
      <p>正在构建场景 {{ Math.round(progress * 100) }}%</p>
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
  import { PLANETS, SUN } from './common/data/planets.js';
  import { PROJECTS, getProject } from './common/data/projects.js';
  import useTransitionStore from '@/store/transition.js';

  // 目录与天体共用同一份数据：planet 提供 3D 锚点与色点，projects 提供展示文案
  // 恒星也参与目录（简历页挂在太阳上），因此这里把 SUN 与八大行星合并
  const projectEntries = [SUN, ...PLANETS].filter((planet) => planet.page && PROJECTS[planet.id]).map((planet) => ({
    ...PROJECTS[planet.id],
    planetId: planet.id,
    path: planet.page.path,
    color: planet.themeColor,
  }));

  // ===== 本页职责与数据流 =====
  // 页面只做 DOM 层：挂载 3D 容器、渲染 UI 与信息卡、把交互转成路由跳转，脏活都在 common/ 里。
  // 1. 下行：滑块/按钮 --watch--> SolarSystem 的 setTimeScale / setPaused / setOrbitsVisible
  // 2. 上行：SolarSystem 每帧回调 onHoverChange / onHoverMove --> 组件响应式状态 --> 模板（信息卡位置）
  // 3. 跳转：点击行星 --> handleSelect --> 3D 放大 + pinia 遮罩 --> 延时 router.push（遮罩在 app.vue 淡出）
  // 4. 信息卡：planet.id --> projects.js 取项目文案；planets.js 只提供 3D 定位与配色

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
  const activeProject = computed(() => (hovered.value ? getProject(hovered.value.id) : null));
  const directoryOpen = ref(window.innerWidth > 900);
  const paused = ref(false);
  const speed = ref(CONFIG.timeScale.default);
  const orbitsVisible = ref(true);
  const timeScaleRange = CONFIG.timeScale;

  // 行星在屏幕上的位置（由 3D 循环每帧回传）
  // 来源是 Vector3.project(camera)：世界坐标 → NDC → 屏幕像素，用来让 DOM 信息卡跟着行星走
  const tipPosition = reactive({ x: 0, y: 0 });
  let pushTimer = null;

  // 信息卡默认贴在行星上方；靠近窗口边缘时翻转，避免出屏
  // 用 transform 而不是 left/top：transform 走合成层，60fps 每帧更新也不会触发重排
  const TIP_WIDTH = 300;
  const TIP_GAP = 26;
  const tipStyle = computed(() => {
    const flipX = tipPosition.x > window.innerWidth - TIP_WIDTH - 40;
    const offsetX = flipX ? -(TIP_WIDTH + TIP_GAP) : TIP_GAP;
    return { transform: `translate3d(${tipPosition.x + offsetX}px, ${tipPosition.y}px, 0)` };
  });

  // 行星太靠上时改为向下展开，避免卡片被视口裁掉
  const tipBelow = computed(() => tipPosition.y < 260);

  // ===== 目录联动 =====
  // 目录项悬停时直接复用 3D 侧的 hover 状态，行星会放大、公转降速，信息卡也会跟着出现
  function highlightProject(planetId) {
    system.value?.setHovered(system.value.getBodyById(planetId));
  }

  function clearProjectHighlight() {
    system.value?.setHovered(null);
  }

  function toggleDirectory() {
    directoryOpen.value = !directoryOpen.value;
    if (!directoryOpen.value) clearProjectHighlight();
  }

  function handleDirectoryClick(event, project) {
    // 保留 Ctrl / Cmd / Shift 点击的新标签页行为
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();

    const body = system.value?.getBodyById(project.planetId);
    if (body) {
      handleSelect(body);
      return;
    }
    // 场景还没初始化完成时直接走路由，避免目录点击无响应
    router.push(project.path);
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

  // 顶部渐变遮罩：让页头与目录在亮色行星/纹理上仍然可读
  .solar-page::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 230px;
    z-index: 9;
    background: linear-gradient(180deg, rgba(4, 6, 15, 0.88), rgba(4, 6, 15, 0));
    pointer-events: none;
  }

  .solar-stage {
    position: absolute;
    inset: 0;
  }

  .site-header {
    position: absolute;
    top: 28px;
    left: 36px;
    right: 36px;
    z-index: 12;
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 24px;
    pointer-events: none;
  }

  .site-identity {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .site-name-row {
    display: flex;
    align-items: baseline;
    gap: 12px;
  }

  .site-name {
    font-size: 28px;
    font-weight: 600;
    letter-spacing: 6px;
    color: #f4f8ff;
    text-shadow: 0 0 18px rgba(120, 180, 255, 0.55);
  }

  .site-role {
    font-size: 12px;
    letter-spacing: 2px;
    color: rgba(180, 205, 240, 0.7);
  }

  .site-tagline {
    font-size: 12px;
    letter-spacing: 1px;
    color: rgba(180, 205, 240, 0.55);
  }

  .site-nav {
    display: flex;
    align-items: center;
    gap: 10px;
    pointer-events: auto;
  }

  .site-link {
    padding: 7px 16px;
    font-family: inherit;
    font-size: 12px;
    letter-spacing: 1px;
    color: rgba(200, 220, 250, 0.8);
    background: rgba(20, 32, 54, 0.55);
    border: 1px solid rgba(110, 155, 220, 0.28);
    border-radius: 18px;
    cursor: pointer;
    backdrop-filter: blur(6px);
    text-decoration: none;
    transition: all 0.25s ease;

    &:hover {
      color: #fff;
      border-color: rgba(130, 190, 255, 0.65);
      background: rgba(30, 52, 86, 0.8);
    }
  }

  .project-directory {
    position: absolute;
    top: 104px;
    left: 36px;
    z-index: 11;
    display: flex;
    gap: 10px;
    max-width: calc(100% - 72px);
    padding-bottom: 4px;
    overflow-x: auto;
    pointer-events: auto;
    scrollbar-width: none;
  }

  .project-directory::-webkit-scrollbar {
    display: none;
  }

  .dir-item {
    flex: 0 0 auto;
    display: flex;
    align-items: center;
    gap: 10px;
    width: 156px;
    padding: 10px 12px;
    background: rgba(10, 18, 32, 0.66);
    border: 1px solid rgba(110, 155, 220, 0.22);
    border-radius: 10px;
    text-decoration: none;
    backdrop-filter: blur(8px);
    transition: border-color 0.2s ease, background 0.2s ease, transform 0.2s ease;

    &:hover,
    &:focus-visible {
      border-color: var(--planet-color);
      background: rgba(16, 28, 48, 0.86);
      transform: translateY(-2px);
    }
  }

  .dir-dot {
    flex: 0 0 auto;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--planet-color);
    box-shadow: 0 0 10px var(--planet-color);
  }

  .dir-copy {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .dir-title {
    overflow: hidden;
    font-size: 13px;
    font-weight: 600;
    color: #fff;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .dir-meta {
    overflow: hidden;
    font-size: 10px;
    letter-spacing: 0.5px;
    color: rgba(170, 200, 235, 0.62);
    text-overflow: ellipsis;
    white-space: nowrap;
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

  .planet-tip-anchor {
    position: absolute;
    top: 0;
    left: 0;
    z-index: 10;
    pointer-events: none;
    will-change: transform;
  }

  .planet-tip {
    width: 300px;
    padding: 16px 18px;
    background: rgba(10, 18, 32, 0.86);
    border: 1px solid rgba(110, 165, 235, 0.35);
    border-radius: 12px;
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.5);
    backdrop-filter: blur(10px);
    pointer-events: none;
    transform: translateY(calc(-100% - 18px));

    &.is-below {
      transform: translateY(18px);
    }

    &.is-disabled {
      border-color: rgba(140, 150, 170, 0.35);
      opacity: 0.92;
    }

    .tip-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 6px;
    }

    .tip-name {
      font-size: 16px;
      font-weight: 600;
      color: #fff;
    }

    .tip-kind {
      flex: 0 0 auto;
      padding: 2px 8px;
      font-size: 10px;
      letter-spacing: 1px;
      color: rgba(150, 195, 245, 0.85);
      background: rgba(45, 80, 130, 0.35);
      border: 1px solid rgba(110, 165, 235, 0.28);
      border-radius: 10px;
    }

    .tip-desc {
      font-size: 12px;
      line-height: 1.7;
      color: rgba(200, 218, 242, 0.9);
    }

    .tip-tags {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 10px;
    }

    .tip-tags span {
      padding: 2px 8px;
      font-size: 11px;
      color: rgba(170, 205, 245, 0.9);
      background: rgba(35, 62, 100, 0.45);
      border: 1px solid rgba(100, 150, 215, 0.22);
      border-radius: 10px;
    }

    .tip-metrics {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 12px;
      margin: 10px 0 0;
      padding: 0;
      list-style: none;
      font-size: 11px;
      color: rgba(185, 210, 242, 0.85);
    }

    .tip-metrics li {
      position: relative;
      padding-left: 10px;
    }

    .tip-metrics li::before {
      content: '';
      position: absolute;
      top: 6px;
      left: 0;
      width: 4px;
      height: 4px;
      border-radius: 50%;
      background: rgba(127, 192, 255, 0.8);
    }

    .tip-page {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-top: 12px;
      padding-top: 10px;
      font-size: 12px;
      color: #7fc0ff;
      border-top: 1px solid rgba(110, 155, 220, 0.22);
    }

    .tip-arrow {
      font-size: 14px;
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

  @media (max-width: 900px) {
    .solar-page::before {
      height: 170px;
    }

    .site-header {
      top: 18px;
      left: 20px;
      right: 20px;
    }

    .site-name {
      font-size: 22px;
      letter-spacing: 4px;
    }

    .site-tagline {
      display: none;
    }

    .site-link {
      padding: 6px 12px;
      font-size: 11px;
    }

    .project-directory {
      top: 78px;
      left: 20px;
      right: 20px;
      max-width: none;
    }

    .dir-item {
      width: 144px;
    }
  }

  @media (max-width: 420px) {
    .site-role {
      display: none;
    }

    .site-nav {
      gap: 6px;
    }

    .site-link {
      padding: 6px 10px;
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
