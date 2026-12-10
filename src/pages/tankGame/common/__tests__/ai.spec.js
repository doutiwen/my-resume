import { describe, expect, it } from 'vitest';
import { AI } from '../components/index.js';
import { BEHAVIOR_PROFILES } from '../ai/profiles.js';
import { updatePerception } from '../ai/perception.js';
import { updateAIState, setAIState } from '../ai/fsm.js';
import { findPath } from '../ai/pathfinding.js';
import { segmentIntersectsAabb, circleIntersectsAabb } from '../utils/geometry.js';

describe('AI geometry', () => {
  it('线段能检测到挡在中间的 AABB', () => {
    const box = { x: 0, z: 5, width: 2, depth: 2 };
    expect(segmentIntersectsAabb(0, 0, 0, 10, box)).toBe(true);
    expect(segmentIntersectsAabb(-4, 0, -4, 10, box)).toBe(false);
  });

  it('圆与 AABB 相交检测正常', () => {
    const box = { x: 0, z: 0, width: 2, depth: 2 };
    expect(circleIntersectsAabb(0, 0, 0.5, box)).toBe(true);
    expect(circleIntersectsAabb(2, 0, 0.5, box)).toBe(false);
  });
});

describe('AI perception', () => {
  it('没有遮挡时能看到玩家，并记录最后可见位置', () => {
    const ai = AI.create();
    const transform = { x: 0, z: 0, yaw: 0 };
    const turret = { yaw: 0 };
    const player = { x: 0, z: 10 };

    updatePerception(
      ai,
      transform,
      turret,
      player,
      true,
      0.15,
      [],
    );

    expect(ai.hasLOS).toBe(true);
    expect(ai.lastSeenZ).toBe(10);
    expect(ai.reactionTimer).toBeGreaterThan(0);
  });

  it('掩体挡住视线时丢失目标', () => {
    const ai = AI.create();
    const transform = { x: 0, z: 0, yaw: 0 };
    const turret = { yaw: 0 };
    const player = { x: 0, z: 10 };
    const obstacles = [{ x: 0, z: 5, width: 2, depth: 2 }];

    updatePerception(
      ai,
      transform,
      turret,
      player,
      true,
      0.15,
      obstacles,
    );

    expect(ai.hasLOS).toBe(false);
    expect(ai.lostTimer).toBeGreaterThan(0);
  });
});

describe('AI FSM', () => {
  const profile = BEHAVIOR_PROFILES.harasser;
  const health = { hp: 100, maxHp: 100 };
  const transform = { x: 0, z: 0 };

  it('看到远处玩家进入 chase，进入射程进入 attack', () => {
    const ai = AI.create();
    ai.hasLOS = true;
    ai.distance = 30;

    updateAIState(ai, profile, health, transform);
    expect(ai.state).toBe('chase');

    ai.distance = 5;
    updateAIState(ai, profile, health, transform);
    expect(ai.state).toBe('attack');
  });

  it('丢失视线后从 attack 进入 search', () => {
    const ai = AI.create();
    setAIState(ai, 'attack');
    ai.hasLOS = false;
    ai.lostTimer = 1;

    updateAIState(ai, profile, health, transform);
    expect(ai.state).toBe('search');
  });

  it('低血量会触发一次 retreat', () => {
    const ai = AI.create();
    ai.hasLOS = true;
    ai.distance = 10;
    health.hp = 10;

    updateAIState(ai, profile, health, transform);
    expect(ai.state).toBe('retreat');
    expect(ai.retreatCooldown).toBeGreaterThan(0);
  });
});

describe('AI pathfinding', () => {
  function createGrid() {
    return {
      cellSize: 1,
      half: 5,
      cols: 10,
      rows: 10,
      blocked: new Uint8Array(100),
      agentRadius: 0.3,
    };
  }

  it('能绕过墙找到路径', () => {
    const grid = createGrid();

    // 在第 5 列放一堵墙，只留下最上面一行可通行
    for (let row = 0; row < 9; row++) {
      grid.blocked[row * grid.cols + 5] = 1;
    }

    const path = findPath(grid, -4, 0, 4, 0, []);
    expect(path.length).toBeGreaterThan(0);
    expect(path[path.length - 1].x).toBeCloseTo(4);
    expect(path[path.length - 1].z).toBeCloseTo(0);
  });

  it('完全封死时返回空路径', () => {
    const grid = createGrid();

    for (let row = 0; row < grid.rows; row++) {
      grid.blocked[row * grid.cols + 5] = 1;
    }

    expect(findPath(grid, -4, 0, 4, 0, [])).toEqual([]);
  });
});
