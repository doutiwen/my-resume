import { describe, expect, it, vi } from 'vitest';
import { GameLoop } from '../core/loop.js';

describe('GameLoop', () => {
  it('按固定步长执行 update', () => {
    const update = vi.fn();
    const render = vi.fn();
    const loop = new GameLoop({ update, render });

    loop.advance(1 / 30);

    expect(update).toHaveBeenCalledTimes(2);
    expect(render).toHaveBeenCalledTimes(1);
  });

  it('maxSubSteps 限制单帧补帧次数', () => {
    const update = vi.fn();
    const loop = new GameLoop({
      update,
      render: () => {},
      maxSubSteps: 3,
    });

    loop.advance(1);

    expect(update).toHaveBeenCalledTimes(3);
  });

  it('渲染 alpha 始终在 [0, 1) 内', () => {
    let alpha = -1;
    const loop = new GameLoop({
      update: () => {},
      render: (value) => {
        alpha = value;
      },
    });

    loop.advance(1 / 120);

    expect(alpha).toBeGreaterThanOrEqual(0);
    expect(alpha).toBeLessThan(1);
  });
});
