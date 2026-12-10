/**
 * 极简游戏状态机：状态只关心 enter/exit/update，不持有业务数据。
 * 流程（Playing/Paused/Victory/Defeat）放这里，ECS 继续只管实体。
 */
export class StateMachine {
  constructor(initial = null) {
    this.states = new Map();
    this.context = null;
    this.current = null;
    this.currentState = null;
    this.initial = initial;
  }

  addState(name, state = {}) {
    this.states.set(name, state);
    return this;
  }

  init(context, name = this.initial) {
    this.context = context;
    this.current = null;
    this.currentState = null;
    return this.transition(name);
  }

  transition(name, payload) {
    const next = this.states.get(name);
    if (!next) throw new Error(`Unknown state: ${name}`);
    if (name === this.current) return this;

    this.currentState?.exit?.(this.context, name, payload);
    this.current = name;
    this.currentState = next;
    next.enter?.(this.context, payload);
    return this;
  }

  /** 强制重新进入当前状态，用于“重开一局”时重新启动循环 */
  restart(name = this.current, payload) {
    const state = this.states.get(name);
    if (!state) throw new Error(`Unknown state: ${name}`);

    this.currentState?.exit?.(this.context, name, payload);
    this.current = name;
    this.currentState = state;
    state.enter?.(this.context, payload);
    return this;
  }

  is(name) {
    return this.current === name;
  }

  update(...args) {
    this.currentState?.update?.(this.context, ...args);
  }
}
