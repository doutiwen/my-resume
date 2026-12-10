import { describe, expect, it, vi } from 'vitest';
import { StateMachine } from '../core/stateMachine.js';

describe('StateMachine', () => {
  it('按顺序触发 exit / enter', () => {
    const calls = [];
    const fsm = new StateMachine();
    fsm.addState('boot', {
      enter: () => calls.push('boot:enter'),
      exit: () => calls.push('boot:exit'),
    });
    fsm.addState('playing', {
      enter: () => calls.push('playing:enter'),
      exit: () => calls.push('playing:exit'),
    });

    fsm.init({}, 'boot');
    fsm.transition('playing');

    expect(calls).toEqual(['boot:enter', 'boot:exit', 'playing:enter']);
    expect(fsm.is('playing')).toBe(true);
  });

  it('切换到相同状态不会重复 enter', () => {
    const enter = vi.fn();
    const fsm = new StateMachine();
    fsm.addState('playing', { enter });
    fsm.init({}, 'playing');

    fsm.transition('playing');

    expect(enter).toHaveBeenCalledTimes(1);
  });

  it('restart 会强制重新进入状态', () => {
    const enter = vi.fn();
    const fsm = new StateMachine();
    fsm.addState('playing', { enter });
    fsm.init({}, 'playing');

    fsm.restart('playing');

    expect(enter).toHaveBeenCalledTimes(2);
  });

  it('未知状态直接报错', () => {
    const fsm = new StateMachine();
    fsm.addState('boot');
    fsm.init({}, 'boot');

    expect(() => fsm.transition('missing')).toThrow('Unknown state: missing');
  });
});
