import { DEFAULT_DIFFICULTY, resolveDifficulty } from '../difficulty.js';

/**
 * 行为模式配置。
 * 兵种通过 behavior 字段引用这里的一个 profile，共享同一套 FSM / Steering 代码。
 */
export const BEHAVIOR_PROFILES = {
  harasser: {
    preferredRange: 10,
    fireRange: 20,
    retreatHp: 0.25,
    strafeBias: 1,
    patrolRadius: 10,
    weights: {
      seek: 1,
      separation: 1.1,
      avoid: 1.5,
    },
  },

  anchor: {
    preferredRange: 14,
    fireRange: 24,
    retreatHp: 0.2,
    strafeBias: 0.45,
    patrolRadius: 7,
    weights: {
      seek: 0.9,
      separation: 1,
      avoid: 1.25,
    },
  },

  ambusher: {
    preferredRange: 24,
    fireRange: 38,
    retreatHp: 0.35,
    strafeBias: 0.25,
    patrolRadius: 6,
    weights: {
      seek: 0.75,
      separation: 1,
      avoid: 1.6,
    },
  },
};

const profileCache = new Map();

/**
 * 把兵种 profile 和难度修正合并成运行时参数。
 * 结果按 profileId + difficultyId 缓存，避免每个 AI 每帧创建新对象。
 */
export function resolveProfile(
  profileId,
  difficulty = resolveDifficulty(DEFAULT_DIFFICULTY),
) {
  const key = `${profileId}:${difficulty.id}`;
  const cached = profileCache.get(key);
  if (cached) return cached;

  const base = BEHAVIOR_PROFILES[profileId] ?? BEHAVIOR_PROFILES.harasser;
  const mods = difficulty.enemy;

  const resolved = {
    ...base,
    preferredRange: base.preferredRange * mods.preferredRangeScale,
    fireRange: base.fireRange * mods.fireRangeScale,
    retreatHp: base.retreatHp * mods.retreatHpScale,
    strafeBias: base.strafeBias * mods.strafeScale,
    weights: {
      ...base.weights,
      seek: base.weights.seek * mods.aggression,
    },
  };

  profileCache.set(key, resolved);
  return resolved;
}
