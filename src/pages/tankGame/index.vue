<template>
  <div class="tank-page">
    <div ref="stageRef" class="tank-stage"></div>

    <header class="tank-topbar">
      <div class="tank-brand">
        <span class="tank-title">TANK ARENA</span>
        <span class="tank-subtitle">
          ECS · {{ backend.toUpperCase() }} · {{ currentDifficulty.label }}
        </span>
      </div>

      <div class="tank-actions">
        <button
          class="tank-btn"
          :disabled="!playing && !paused"
          @click="togglePause"
        >
          {{ paused ? '继续' : '暂停' }}
        </button>
        <button class="tank-btn" :disabled="loading || !!errorMessage" @click="restart">
          重开
        </button>
        <button
          class="tank-btn"
          :disabled="loading || !!errorMessage || status === 'menu'"
          @click="openMenu"
        >
          难度
        </button>
        <button
          class="tank-btn"
          :class="{ 'is-active': debugEnabled }"
          :disabled="loading || !!errorMessage"
          @click="toggleDebug"
        >
          调试
        </button>
      </div>
    </header>

    <aside class="tank-hud">
      <div class="tank-hud-row">
        <span class="tank-hud-label">装甲</span>
        <div class="tank-hp">
          <i :style="{ width: `${hpPercent}%` }"></i>
        </div>
        <span class="tank-hud-value">{{ hud.hp }} / {{ hud.maxHp }}</span>
      </div>
      <div v-if="hud.invuln > 0" class="tank-shield">
        护盾 {{ hud.invuln.toFixed(1) }}s
      </div>

      <div class="tank-stats">
        <div class="tank-stat">
          <span>敌人</span>
          <strong>{{ hud.enemies }}</strong>
        </div>
        <div class="tank-stat">
          <span>波次</span>
          <strong>{{ hud.wave }}</strong>
        </div>
        <div class="tank-stat">
          <span>得分</span>
          <strong>{{ hud.score }}</strong>
        </div>
      </div>
    </aside>

    <aside v-if="debugEnabled && !loading && !errorMessage" class="tank-debug">
      <div class="tank-debug-head">
        <span>DEBUG</span>
        <span>{{ Math.round(debug.fps) }} FPS</span>
      </div>

      <div class="tank-debug-row">
        <span>状态</span><b>{{ debug.status }}</b>
      </div>
      <div class="tank-debug-row">
        <span>后端</span><b>{{ debug.backend }}</b>
      </div>
      <div class="tank-debug-row">
        <span>难度</span><b>{{ debug.difficulty }} · 集火 {{ debug.maxAttackers }}</b>
      </div>
      <div class="tank-debug-row">
        <span>关卡</span>
        <b>
          {{ debug.level?.label || '—' }}
          · 波次 {{ debug.level?.waveNumber || 0 }}/{{ debug.level?.waveTotal || 0 }}
          · 存活 {{ debug.level?.wave?.alive || 0 }}
        </b>
      </div>
      <div class="tank-debug-row">
        <span>实体</span><b>{{ debug.entities }}</b>
      </div>
      <div class="tank-debug-row">
        <span>玩家</span><b>{{ playerLine }}</b>
      </div>

      <div class="tank-debug-section">系统耗时</div>
      <div
        v-for="system in debug.systems"
        :key="system.name"
        class="tank-debug-row"
      >
        <span>{{ system.name }}</span>
        <b>{{ system.avgMs.toFixed(2) }} ms</b>
      </div>

      <div class="tank-debug-section">敌人 AI</div>
      <div
        v-for="enemy in debug.enemies"
        :key="enemy.id"
        class="tank-debug-row"
      >
        <span>#{{ enemy.id }} {{ enemy.archetypeId }} · {{ enemy.state }}</span>
        <b>
          {{ enemy.hp }} HP · {{ enemy.hasLOS ? 'LOS' : 'NO' }}
          · {{ enemy.allowedToFire ? 'FIRE' : 'HOLD' }}
          · {{ enemy.pathLength }}wp
        </b>
      </div>

      <div class="tank-debug-section">实体组件</div>
      <div
        v-for="entity in debug.entityList"
        :key="entity.id"
        class="tank-debug-entity"
      >
        <span>#{{ entity.id }}</span>
        <span>{{ entity.components.join(', ') }}</span>
      </div>
    </aside>

    <div class="tank-hint">
      WASD 移动 · 鼠标瞄准 · 左键开火 · ESC 暂停
    </div>

    <div v-if="loading" class="tank-overlay">
      <div class="tank-spinner"></div>
      <h2>正在初始化 WebGPU</h2>
      <p>编译渲染管线并搭建竞技场…</p>
    </div>

    <div v-else-if="errorMessage" class="tank-overlay">
      <h2>无法启动</h2>
      <p>{{ errorMessage }}</p>
      <p class="tank-overlay-tip">可以用 <code>?webgl=1</code> 在本地临时回退 WebGL 调试。</p>
    </div>

    <div v-else-if="status === 'menu'" class="tank-overlay tank-menu">
      <h2>选择难度</h2>
      <p>难度会改变敌人数量、反应速度、集火人数和预判能力。</p>

      <div class="tank-difficulty-grid">
        <button
          v-for="id in difficultyOrder"
          :key="id"
          class="tank-difficulty-card"
          :class="{ 'is-selected': selectedDifficulty === id }"
          @click="selectedDifficulty = id"
        >
          <span class="tank-difficulty-name">{{ difficulties[id].label }}</span>
          <span class="tank-difficulty-desc">{{ difficulties[id].desc }}</span>
          <span class="tank-difficulty-meta">
            敌人 {{ difficulties[id].enemyCount }} 辆 ·
            同时开火 {{ difficulties[id].enemy.maxAttackers }}
          </span>
        </button>
      </div>

      <button class="tank-btn tank-btn-primary" @click="startGame">
        开始战斗
      </button>
    </div>

    <div v-else-if="result" class="tank-overlay">
      <h2>{{ result === 'victory' ? '区域清除' : '坦克损毁' }}</h2>
      <p>
        {{ result === 'victory'
          ? '所有敌方坦克已被击毁。'
          : '你的坦克被击毁了。' }}
      </p>
      <p class="tank-overlay-score">得分 {{ hud.score }}</p>
      <div class="tank-overlay-actions">
        <button class="tank-btn tank-btn-primary" @click="restart">同难度再来一局</button>
        <button class="tank-btn" @click="openMenu">更换难度</button>
      </div>
    </div>

    <div v-else-if="paused" class="tank-paused">已暂停</div>
  </div>
</template>

<script setup name="tankGame">
  import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue';
  import { Game } from './common/Game.js';
  import {
    DEFAULT_DIFFICULTY,
    DIFFICULTIES,
    DIFFICULTY_ORDER,
  } from './common/difficulty.js';

  function readInitialDifficulty() {
    if (typeof window === 'undefined') return DEFAULT_DIFFICULTY;

    const query = new URLSearchParams(window.location.search).get('difficulty');
    if (query && DIFFICULTIES[query]) return query;

    const stored = window.localStorage.getItem('tankGame.difficulty');
    return stored && DIFFICULTIES[stored] ? stored : DEFAULT_DIFFICULTY;
  }

  const stageRef = ref(null);
  const loading = ref(true);
  const errorMessage = ref('');
  const status = ref('boot');
  const backend = ref('webgpu');
  const debugEnabled = ref(
    typeof window !== 'undefined'
      && new URLSearchParams(window.location.search).has('debug'),
  );
  const difficulties = DIFFICULTIES;
  const difficultyOrder = DIFFICULTY_ORDER;
  const selectedDifficulty = ref(readInitialDifficulty());
  const difficultyId = ref(selectedDifficulty.value);
  const hud = reactive({
    hp: 100,
    maxHp: 100,
    enemies: 0,
    wave: '0/0',
    phase: '',
    score: 0,
    invuln: 0,
  });
  const debug = reactive({
    fps: 0,
    backend: 'webgpu',
    status: 'boot',
    difficulty: '老兵',
    maxAttackers: 2,
    level: null,
    entities: 0,
    player: null,
    enemies: [],
    entityList: [],
    systems: [],
  });

  let game = null;
  let debugTimer = 0;
  let disposed = false;

  const playing = computed(() => status.value === 'playing');
  const paused = computed(() => status.value === 'paused');
  const currentDifficulty = computed(
    () => DIFFICULTIES[difficultyId.value] ?? DIFFICULTIES[DEFAULT_DIFFICULTY],
  );
  const result = computed(() =>
    status.value === 'victory' || status.value === 'defeat' ? status.value : '',
  );
  const hpPercent = computed(() => {
    const max = Math.max(1, hud.maxHp);
    return Math.max(0, Math.min(100, (hud.hp / max) * 100));
  });
  const playerLine = computed(() => {
    const player = debug.player;
    if (!player) return '—';
    return `#${player.id} · ${player.hp}HP · ${player.x.toFixed(1)}, ${player.z.toFixed(1)}`;
  });

  onMounted(async () => {
    window.addEventListener('keydown', handleKeydown);
    debugTimer = window.setInterval(refreshDebug, 250);

    try {
      game = await Game.create({
        container: stageRef.value,
        difficulty: selectedDifficulty.value,
        onHud: (next) => Object.assign(hud, next),
        onStatus: ({
          status: nextStatus,
          backend: nextBackend,
          difficultyId: nextDifficultyId,
        }) => {
          status.value = nextStatus;
          backend.value = nextBackend;
          if (nextDifficultyId) difficultyId.value = nextDifficultyId;
        },
      });

      if (disposed) {
        game.dispose();
        game = null;
      } else {
        game.setDebug(debugEnabled.value);
        refreshDebug();
      }
    } catch (error) {
      console.error('[tankGame] 初始化失败', error);
      errorMessage.value =
        '当前浏览器未启用 WebGPU。请使用最新版 Chrome / Edge，并通过 localhost 或 HTTPS 访问。';
    } finally {
      loading.value = false;
    }
  });

  onBeforeUnmount(() => {
    disposed = true;
    window.clearInterval(debugTimer);
    window.removeEventListener('keydown', handleKeydown);
    game?.dispose();
    game = null;
  });

  function handleKeydown(event) {
    if (event.code === 'F3') {
      event.preventDefault();
      toggleDebug();
      return;
    }
    if (event.code !== 'Escape') return;
    if (loading.value || errorMessage.value || result.value) return;
    togglePause();
  }

  function togglePause() {
    if (!game) return;
    if (playing.value) game.pause();
    else if (paused.value) game.resume();
  }

  function startGame() {
    if (!game) return;
    window.localStorage.setItem('tankGame.difficulty', selectedDifficulty.value);
    game.start(selectedDifficulty.value);
  }

  function openMenu() {
    if (!game) return;
    selectedDifficulty.value = difficultyId.value;
    game.openMenu();
  }

  function restart() {
    if (!game) return;
    game.restart();
  }

  function toggleDebug() {
    if (loading.value || errorMessage.value) return;
    debugEnabled.value = !debugEnabled.value;
    game?.setDebug(debugEnabled.value);
    if (debugEnabled.value) refreshDebug();
  }

  function refreshDebug() {
    if (!game || !debugEnabled.value) return;
    Object.assign(debug, game.getDebugState());
  }
</script>

<style scoped>
.tank-page {
  position: relative;
  width: 100%;
  height: 100vh;
  overflow: hidden;
  background: #0b0f14;
  color: #e8f1f2;
  font-family: 'JetBrains Mono', 'PingFang SC', 'Microsoft YaHei', monospace;
  user-select: none;
}

.tank-stage {
  position: absolute;
  inset: 0;
  cursor: crosshair;
}

.tank-stage :deep(canvas) {
  display: block;
}

.tank-topbar {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  z-index: 5;
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  padding: 20px 24px;
  pointer-events: none;
}

.tank-brand {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.tank-title {
  font-size: 20px;
  font-weight: 700;
  letter-spacing: 5px;
  color: #f2f7f8;
  text-shadow: 0 0 18px rgba(79, 140, 255, 0.35);
}

.tank-subtitle {
  font-size: 11px;
  letter-spacing: 2px;
  color: #7f99a5;
}

.tank-actions {
  display: flex;
  gap: 8px;
  pointer-events: auto;
}

.tank-btn {
  padding: 8px 16px;
  border: 1px solid rgba(127, 153, 165, 0.35);
  border-radius: 6px;
  background: rgba(11, 15, 20, 0.72);
  color: #c9dbe0;
  font: inherit;
  font-size: 12px;
  letter-spacing: 1px;
  cursor: pointer;
  transition: border-color 0.15s ease, color 0.15s ease, background 0.15s ease;
}

.tank-btn:hover:not(:disabled) {
  border-color: #4f8cff;
  color: #ffffff;
  background: rgba(79, 140, 255, 0.16);
}

.tank-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

.tank-btn.is-active {
  border-color: #32f08c;
  color: #9ff5c4;
  background: rgba(50, 240, 140, 0.12);
}

.tank-btn-primary {
  border-color: #4f8cff;
  background: rgba(79, 140, 255, 0.2);
  color: #ffffff;
}

.tank-hud {
  position: absolute;
  top: 92px;
  left: 24px;
  z-index: 4;
  width: 260px;
  padding: 14px 16px;
  border: 1px solid rgba(127, 153, 165, 0.2);
  border-radius: 8px;
  background: rgba(9, 14, 18, 0.72);
  backdrop-filter: blur(8px);
  pointer-events: none;
}

.tank-hud-row {
  display: flex;
  align-items: center;
  gap: 10px;
}

.tank-hud-label {
  font-size: 11px;
  letter-spacing: 1px;
  color: #7f99a5;
}

.tank-hp {
  flex: 1;
  height: 8px;
  overflow: hidden;
  border-radius: 999px;
  background: rgba(127, 153, 165, 0.18);
}

.tank-hp i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: #4f8cff;
  transition: width 0.12s linear;
}

.tank-hud-value {
  font-size: 11px;
  color: #c9dbe0;
  white-space: nowrap;
}

.tank-shield {
  margin-top: 8px;
  color: #32f08c;
  font-size: 11px;
  letter-spacing: 1px;
}

.tank-stats {
  display: flex;
  gap: 28px;
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid rgba(127, 153, 165, 0.16);
}

.tank-stat {
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.tank-stat span {
  font-size: 11px;
  letter-spacing: 1px;
  color: #7f99a5;
}

.tank-stat strong {
  font-size: 18px;
  font-weight: 600;
  color: #f2f7f8;
}

.tank-hint {
  position: absolute;
  bottom: 20px;
  left: 50%;
  z-index: 4;
  transform: translateX(-50%);
  padding: 8px 16px;
  border: 1px solid rgba(127, 153, 165, 0.16);
  border-radius: 999px;
  background: rgba(9, 14, 18, 0.6);
  color: #7f99a5;
  font-size: 11px;
  letter-spacing: 1px;
  white-space: nowrap;
  pointer-events: none;
}

.tank-menu {
  gap: 16px;
}

.tank-difficulty-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  width: min(880px, 100%);
}

.tank-difficulty-card {
  display: grid;
  gap: 8px;
  min-height: 132px;
  padding: 18px;
  border: 1px solid rgba(127, 153, 165, 0.28);
  border-radius: 8px;
  background: rgba(9, 14, 18, 0.72);
  color: #c9dbe0;
  text-align: left;
  font: inherit;
  cursor: pointer;
  transition: border-color 0.15s ease, background 0.15s ease;
}

.tank-difficulty-card:hover {
  border-color: rgba(79, 140, 255, 0.7);
}

.tank-difficulty-card.is-selected {
  border-color: #4f8cff;
  background: rgba(79, 140, 255, 0.14);
}

.tank-difficulty-name {
  font-size: 18px;
  font-weight: 700;
  letter-spacing: 2px;
  color: #f2f7f8;
}

.tank-difficulty-desc {
  color: #9fb4bd;
  font-size: 12px;
  line-height: 1.6;
}

.tank-difficulty-meta {
  margin-top: auto;
  color: #6f8894;
  font-size: 11px;
  letter-spacing: 1px;
}

.tank-overlay-actions {
  display: flex;
  gap: 10px;
}

.tank-overlay {
  position: absolute;
  inset: 0;
  z-index: 10;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 24px;
  background: rgba(5, 8, 11, 0.78);
  backdrop-filter: blur(10px);
  text-align: center;
}

.tank-overlay h2 {
  margin: 0;
  font-size: 26px;
  font-weight: 700;
  letter-spacing: 4px;
  color: #f2f7f8;
}

.tank-overlay p {
  max-width: 520px;
  margin: 0;
  color: #9fb4bd;
  font-size: 13px;
  line-height: 1.8;
}

.tank-overlay-tip {
  color: #6f8894;
}

.tank-overlay-tip code {
  padding: 2px 6px;
  border-radius: 4px;
  background: rgba(127, 153, 165, 0.14);
  color: #c9dbe0;
}

.tank-overlay-score {
  color: #ffd166;
  font-size: 15px;
}

.tank-debug {
  position: absolute;
  top: 92px;
  right: 24px;
  z-index: 5;
  width: 286px;
  max-height: calc(100vh - 140px);
  overflow: hidden;
  padding: 14px 16px;
  border: 1px solid rgba(50, 240, 140, 0.28);
  border-radius: 8px;
  background: rgba(7, 12, 12, 0.82);
  backdrop-filter: blur(8px);
  color: #c9dbe0;
  font-size: 11px;
  line-height: 1.6;
  pointer-events: none;
}

.tank-debug-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
  color: #32f08c;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 2px;
}

.tank-debug-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  padding: 2px 0;
  color: #7f99a5;
}

.tank-debug-row b {
  color: #dce8ec;
  font-weight: 500;
  text-align: right;
  word-break: break-word;
}

.tank-debug-section {
  margin-top: 10px;
  padding-top: 8px;
  border-top: 1px solid rgba(127, 153, 165, 0.16);
  color: #32f08c;
  font-size: 10px;
  letter-spacing: 1px;
}

.tank-debug-entity {
  display: grid;
  grid-template-columns: 42px minmax(0, 1fr);
  gap: 8px;
  padding: 2px 0;
  color: #7f99a5;
}

.tank-debug-entity span:last-child {
  color: #b9cbd2;
  word-break: break-word;
}

.tank-paused {
  position: absolute;
  top: 50%;
  left: 50%;
  z-index: 6;
  transform: translate(-50%, -50%);
  padding: 10px 22px;
  border: 1px solid rgba(79, 140, 255, 0.45);
  border-radius: 6px;
  background: rgba(11, 15, 20, 0.82);
  color: #cfe0ff;
  font-size: 13px;
  letter-spacing: 4px;
  pointer-events: none;
}

.tank-spinner {
  width: 38px;
  height: 38px;
  border: 2px solid rgba(79, 140, 255, 0.2);
  border-top-color: #4f8cff;
  border-radius: 50%;
  animation: tank-spin 0.9s linear infinite;
}

@keyframes tank-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (max-width: 640px) {
  .tank-topbar {
    padding: 14px 16px;
  }

  .tank-title {
    font-size: 16px;
    letter-spacing: 3px;
  }

  .tank-hud {
    top: 76px;
    left: 16px;
    width: calc(100% - 32px);
  }

  .tank-hint {
    max-width: calc(100% - 32px);
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .tank-overlay h2 {
    font-size: 22px;
  }

  .tank-difficulty-grid {
    grid-template-columns: 1fr;
  }

  .tank-difficulty-card {
    min-height: 0;
  }

  .tank-debug {
    display: none;
  }
}
</style>
