export const PHASE = {
  SIMULATE: 'simulate',
  RENDER: 'render',
};

/** 系统就是一段 update(world, dtOrAlpha, frameTime)，按 phase + order 排序执行 */
export function defineSystem({ name, phase = PHASE.SIMULATE, order = 0, update }) {
  return { name, phase, order, update };
}

export class Scheduler {
  constructor(world) {
    this.world = world;
    this.simulate = [];
    this.render = [];
  }

  add(...systems) {
    for (const system of systems) {
      system.lastMs = 0;
      system.avgMs = 0;
      const list = system.phase === PHASE.RENDER ? this.render : this.simulate;
      list.push(system);
    }
    this.simulate.sort((a, b) => a.order - b.order);
    this.render.sort((a, b) => a.order - b.order);
  }

  /** 固定步长模拟：每个系统结束后统一结算 spawn/destroy */
  update(dt) {
    for (const system of this.simulate) {
      this.run(system, dt);
    }
  }

  /** 每帧表现：alpha 用于插值，frameTime 用于相机阻尼/HUD 节流 */
  draw(alpha, frameTime) {
    for (const system of this.render) {
      this.run(system, alpha, frameTime);
    }
  }

  /** 执行系统并记录耗时；avgMs 用指数滑动平均，方便 Debug 面板观察 */
  run(system, primary, frameTime) {
    const start = performance.now();
    system.update(this.world, primary, frameTime);

    const elapsed = performance.now() - start;
    system.lastMs = elapsed;
    system.avgMs = system.avgMs * 0.85 + elapsed * 0.15;
    this.world.flush();
  }

  getStats() {
    return [...this.simulate, ...this.render].map((system) => ({
      name: system.name,
      phase: system.phase,
      order: system.order,
      lastMs: system.lastMs,
      avgMs: system.avgMs,
    }));
  }

  resetStats() {
    for (const system of [...this.simulate, ...this.render]) {
      system.lastMs = 0;
      system.avgMs = 0;
    }
  }
}
