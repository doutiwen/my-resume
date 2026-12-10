/** 关卡目标与胜负状态 */
export class ObjectiveTracker {
  constructor() {
    this.result = null;
  }

  setVictory() {
    if (!this.result) this.result = 'victory';
  }

  setDefeat() {
    if (!this.result) this.result = 'defeat';
  }

  get finished() {
    return this.result !== null;
  }
}
