/**
 * 固定步长游戏循环。
 *
 * WebGPU 渲染器自己维护 requestAnimationFrame/XR 生命周期，
 * 所以 start/stop 直接委托给 renderer.setAnimationLoop。
 * advance() 不依赖浏览器 API，方便 Vitest 直接测。
 */
export class GameLoop {
  constructor({ update, render, fixedStep = 1 / 60, maxSubSteps = 5 }) {
    this.update = update;
    this.render = render;
    this.fixedStep = fixedStep;
    this.maxSubSteps = maxSubSteps;
    this.accumulator = 0;
    this.lastTime = 0;
    this.running = false;
    this.driver = null;
  }

  attach(driver) {
    this.driver = driver;
  }

  start() {
    if (this.running || !this.driver) return;
    this.running = true;
    this.accumulator = 0;
    this.lastTime = performance.now();
    this.driver.setAnimationLoop(this.frame);
  }

  stop() {
    this.running = false;
    this.driver?.setAnimationLoop(null);
  }

  advance(frameTime) {
    this.accumulator += Math.min(frameTime, 0.25);
    let steps = 0;

    while (this.accumulator >= this.fixedStep && steps < this.maxSubSteps) {
      this.update(this.fixedStep);
      this.accumulator -= this.fixedStep;
      steps++;
    }

    // 帧率过低时丢弃积压，避免死亡螺旋
    if (steps === this.maxSubSteps) this.accumulator = 0;

    this.render(this.accumulator / this.fixedStep, frameTime);
  }

  frame = (time) => {
    if (!this.running) return;
    const now = typeof time === 'number' ? time : performance.now();
    const frameTime = (now - this.lastTime) / 1000;
    this.lastTime = now;
    this.advance(frameTime);
  };
}
