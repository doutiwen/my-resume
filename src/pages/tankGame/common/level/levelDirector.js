import { ObjectiveTracker } from './objectiveTracker.js';
import { WaveDirector } from './waveDirector.js';

/**
 * 关卡总导演：阶段状态机。
 * - wait: 等待计时结束
 * - wave: 交给 WaveDirector 刷怪，清空后进入下一阶段
 * - end: 写入胜负结果
 */
export class LevelDirector {
  constructor(doc, difficulty) {
    this.doc = doc;
    this.difficulty = difficulty;
    this.phaseById = new Map((doc.phases ?? []).map((phase) => [phase.id, phase]));
    this.currentPhaseId = doc.phases?.[0]?.id ?? null;
    this.phaseTimer = 0;
    this.waveDirector = null;
    this.objective = new ObjectiveTracker();
    this.started = false;
    this.waveNumber = 0;
    this.waveTotal = (doc.phases ?? []).filter((phase) => phase.type === 'wave').length;
  }

  start() {
    if (this.started) return;
    this.started = true;
    this.enterPhase(this.currentPhaseId);
  }

  update(world, dt) {
    if (!this.started || this.objective.finished) return;

    const phase = this.phaseById.get(this.currentPhaseId);
    if (!phase) {
      this.objective.setVictory();
      return;
    }

    if (phase.type === 'wait') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) this.transition(phase.next);
      return;
    }

    if (phase.type === 'wave') {
      this.waveDirector.update(world, dt);
      if (this.waveDirector.isCleared()) this.transition(phase.next);
      return;
    }

    if (phase.type === 'end') {
      if (phase.result === 'defeat') this.objective.setDefeat();
      else this.objective.setVictory();
    }
  }

  enterPhase(phaseId) {
    if (!phaseId) {
      this.objective.setVictory();
      return;
    }

    const phase = this.phaseById.get(phaseId);
    if (!phase) {
      this.objective.setVictory();
      return;
    }

    this.currentPhaseId = phaseId;
    this.phaseTimer = phase.duration ?? 0;
    this.waveDirector = null;

    if (phase.type === 'wave') {
      this.waveNumber++;
      this.waveDirector = new WaveDirector(
        phase.wave,
        this.doc.spawns?.enemies ?? [],
      );
      this.waveDirector.start();
      return;
    }

    if (phase.type === 'end') {
      if (phase.result === 'defeat') this.objective.setDefeat();
      else this.objective.setVictory();
    }
  }

  transition(nextPhaseId) {
    if (!nextPhaseId) {
      this.objective.setVictory();
      return;
    }
    this.enterPhase(nextPhaseId);
  }

  onEnemyKilled(entity) {
    this.waveDirector?.onEnemyKilled(entity);
  }

  markDefeat() {
    this.objective.setDefeat();
  }

  isComplete() {
    return this.objective.result === 'victory';
  }

  isDefeat() {
    return this.objective.result === 'defeat';
  }

  get currentPhase() {
    return this.phaseById.get(this.currentPhaseId) ?? null;
  }

  getHud() {
    return {
      phase: this.currentPhase?.label ?? '',
      wave: `${this.waveNumber}/${this.waveTotal}`,
      waveNumber: this.waveNumber,
      waveTotal: this.waveTotal,
    };
  }

  getDebugState() {
    return {
      phase: this.currentPhaseId,
      label: this.currentPhase?.label ?? '',
      type: this.currentPhase?.type ?? '',
      result: this.objective.result,
      waveNumber: this.waveNumber,
      waveTotal: this.waveTotal,
      wave: this.waveDirector?.getDebugState() ?? null,
    };
  }
}
