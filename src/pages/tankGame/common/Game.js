import { GameLoop } from './core/loop.js';
import { Scheduler } from './core/scheduler.js';
import { StateMachine } from './core/stateMachine.js';
import { World } from './core/world.js';
import { KeyboardMouseInput } from './input/keyboardMouse.js';
import { GameRenderer } from './render/GameRenderer.js';
import { buildLevelDocument } from './level/levelDocument.js';
import { loadLevel } from './level/levelLoader.js';
import { AI, Health, Tank, Transform } from './components/index.js';
import { DEFAULT_DIFFICULTY, resolveDifficulty } from './difficulty.js';
import {
  aiSystem,
  collisionSystem,
  combatSystem,
  createHudSystem,
  createInputSystem,
  createRenderSyncSystem,
  levelSystem,
  lifetimeSystem,
  movementSystem,
  readHud,
  tankControlSystem,
} from './systems/index.js';

/**
 * Game 只做装配和生命周期：
 * - 创建 World/Renderer/Input/Scheduler/Loop/StateMachine；
 * - 注册系统；
 * - 处理开始、暂停、重开、结束和 HUD/Debug 数据。
 */
export class Game {
  static async create(options) {
    const game = new Game(options);
    await game.init();
    return game;
  }

  constructor({
    container,
    onHud,
    onStatus,
    difficulty = DEFAULT_DIFFICULTY,
  }) {
    this.container = container;
    this.onHud = onHud;
    this.onStatus = onStatus;
    this.difficultyConfig = resolveDifficulty(difficulty);
    this.difficultyId = this.difficultyConfig.id;

    this.world = new World();
    this.renderer = new GameRenderer(container);
    this.input = new KeyboardMouseInput(container);
    this.scheduler = new Scheduler(this.world);

    this.loop = new GameLoop({
      update: (dt) => this.update(dt),
      render: (alpha, frameTime) => this.draw(alpha, frameTime),
    });

    this.fps = 0;
    this.fpsTime = 0;
    this.fpsFrames = 0;

    this.fsm = new StateMachine();
    this.fsm.addState('boot');
    this.fsm.addState('menu', {
      enter: () => {
        this.loop.stop();
        this.emitStatus();
        this.emitHud();
        // 菜单背景保留当前竞技场，先渲染一帧静态画面
        this.scheduler.draw(0, 0);
        this.renderer.render();
      },
    });
    this.fsm.addState('playing', {
      enter: () => {
        this.loop.start();
        this.emitStatus();
      },
    });
    this.fsm.addState('paused', {
      enter: () => {
        this.loop.stop();
        this.emitStatus();
        this.emitHud();
      },
    });
    this.fsm.addState('victory', {
      enter: () => this.enterFinished(),
    });
    this.fsm.addState('defeat', {
      enter: () => this.enterFinished(),
    });
    this.fsm.init(this, 'boot');

    this.handleVisibility = () => {
      if (document.hidden && this.fsm.is('playing')) this.pause();
    };
  }

  get status() {
    return this.fsm.current;
  }

  async init() {
    await this.renderer.init();
    this.loop.attach(this.renderer.gpu);

    this.scheduler.add(
      createInputSystem({ adapter: this.input, view: this.renderer }),
      levelSystem,
      aiSystem,
      tankControlSystem,
      movementSystem,
      collisionSystem,
      combatSystem,
      lifetimeSystem,
      createRenderSyncSystem(this.renderer),
      createHudSystem((hud) => this.onHud?.(hud)),
    );

    this.input.attach(this.renderer.gpu.domElement);
    document.addEventListener('visibilitychange', this.handleVisibility);

    this.resetLevel();
    this.fsm.transition('menu');
  }

  resetLevel() {
    this.world.reset();
    this.world.meta.difficultyId = this.difficultyId;
    this.world.meta.difficulty = this.difficultyConfig;
    this.renderer.clearEntities();
    this.input.reset();
    this.scheduler.resetStats();

    this.levelDocument = buildLevelDocument(this.difficultyConfig);
    loadLevel(this.world, this.levelDocument, this.difficultyConfig);
    this.world.flush();

    const player = this.world.meta.playerEntity;
    if (player && this.world.has(player, Transform)) {
      const transform = this.world.get(player, Transform);
      this.renderer.snapCamera(transform.x, transform.z);
    }

    this.emitHud();
  }

  start(difficultyId = this.difficultyId) {
    this.loop.stop();
    this.difficultyConfig = resolveDifficulty(difficultyId);
    this.difficultyId = this.difficultyConfig.id;
    this.resetLevel();
    this.fsm.restart('playing');
  }

  openMenu() {
    this.loop.stop();
    this.fsm.transition('menu');
  }

  pause() {
    if (!this.fsm.is('playing')) return;
    this.fsm.transition('paused');
  }

  resume() {
    if (!this.fsm.is('paused')) return;
    this.fsm.transition('playing');
  }

  restart() {
    this.start(this.difficultyId);
  }

  update(dt) {
    this.scheduler.update(dt);
    this.consumeEvents();
  }

  consumeEvents() {
    const kills = this.world.events.drain('kill');

    for (const event of kills) {
      if (event.killerTeam === 'player') {
        this.world.meta.score += 100;
      }
      if (event.team === 'player') {
        this.world.meta.level?.markDefeat();
        this.world.events.clear();
        this.finish('defeat');
        return;
      }
      if (event.team === 'enemy') {
        this.world.meta.level?.onEnemyKilled(event.entity);
      }
    }

    // damage/fire 本帧不需要消费，清掉避免事件队列持续增长
    this.world.events.clear();

    if (this.world.meta.level?.isComplete()) {
      this.finish('victory');
    }
  }

  draw(alpha, frameTime) {
    const frame = Number.isFinite(frameTime) ? frameTime : 0;
    this.fpsTime += frame;
    this.fpsFrames += 1;
    if (this.fpsTime >= 0.5) {
      this.fps = this.fpsFrames / this.fpsTime;
      this.fpsTime = 0;
      this.fpsFrames = 0;
    }

    this.scheduler.draw(alpha, frameTime);

    const player = this.world.meta.playerEntity;
    if (player && this.world.has(player, Transform)) {
      const transform = this.world.get(player, Transform);
      this.renderer.updateCamera(transform.x, transform.z, frameTime);
    }

    this.renderer.render();
  }

  finish(result) {
    if (!this.fsm.is('playing')) return;
    this.fsm.transition(result);
  }

  enterFinished() {
    this.loop.stop();
    this.emitHud();
    this.emitStatus();
  }

  emitHud() {
    this.onHud?.(readHud(this.world));
  }

  emitStatus() {
    this.onStatus?.({
      status: this.fsm.current,
      backend: this.renderer.backend,
      difficultyId: this.difficultyId,
      difficultyLabel: this.difficultyConfig.label,
    });
  }

  setDebug(enabled) {
    this.renderer.setDebug(enabled);
    // 暂停/结束时循环已停，切换调试碰撞体后补一帧，避免看不到变化
    if (!this.loop.running) {
      this.scheduler.draw(0, 0);
      this.renderer.render();
    }
  }

  getDebugState() {
    const player = this.world.meta.playerEntity;
    let playerState = null;

    if (player && this.world.has(player, Transform)) {
      const transform = this.world.get(player, Transform);
      const health = worldHealth(this.world, player);
      const healthData = this.world.has(player, Health)
        ? this.world.get(player, Health)
        : null;
      playerState = {
        id: player,
        x: transform.x,
        z: transform.z,
        hp: health,
        invuln: healthData?.invulnTimer ?? 0,
      };
    }

    const enemies = [];
    for (const entity of this.world.query(Tank, Health, AI, Transform)) {
      const tank = this.world.get(entity, Tank);
      if (tank.team !== 'enemy') continue;
      const ai = this.world.get(entity, AI);
      const health = this.world.get(entity, Health);
      const transform = this.world.get(entity, Transform);
      enemies.push({
        id: entity,
        archetypeId: ai.archetypeId,
        profileId: ai.profileId,
        state: ai.state,
        hasLOS: ai.hasLOS,
        allowedToFire: ai.allowedToFire,
        sight: ai.sight,
        pathLength: ai.path.length,
        distance: ai.distance,
        hp: health.hp,
        x: transform.x,
        z: transform.z,
      });
    }

    const entityList = [];
    for (const entity of this.world.entities) {
      if (entityList.length >= 6) break;
      const components = [];
      for (const [name, store] of this.world.stores) {
        if (store.has(entity)) components.push(name);
      }
      entityList.push({ id: entity, components });
    }

    return {
      fps: this.fps,
      backend: this.renderer.backend,
      status: this.fsm.current,
      difficulty: this.difficultyConfig.label,
      difficultyId: this.difficultyId,
      maxAttackers: this.difficultyConfig.enemy.maxAttackers,
      level: this.world.meta.level?.getDebugState() ?? null,
      entities: this.world.entityCount,
      player: playerState,
      enemies,
      entityList,
      systems: this.scheduler.getStats(),
    };
  }

  dispose() {
    this.loop.stop();
    this.input.dispose();
    document.removeEventListener('visibilitychange', this.handleVisibility);
    this.renderer.dispose();
    this.world.reset();
  }
}

function worldHealth(world, entity) {
  if (!world.has(entity, Health)) return 0;
  return world.get(entity, Health).hp;
}
