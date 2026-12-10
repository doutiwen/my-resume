/**
 * 高层状态机：只决定“现在该做什么”，不负责具体移动和开火。
 * 状态尽量少，行为差异通过兵种 profile 的参数体现。
 */
export function setAIState(ai, state) {
  if (ai.state === state) return;

  ai.state = state;
  ai.stateTimer = 0;
  ai.path = [];
  ai.pathIndex = 0;
  ai.repathTimer = 0;
}

export function updateAIState(ai, profile, health, transform) {
  const hpRatio = health.hp / Math.max(1, health.maxHp);

  // 低血量时进入一次撤退，避免同一辆坦克在阈值附近来回抖动
  if (
    hpRatio <= profile.retreatHp
    && ai.state !== 'retreat'
    && ai.retreatCooldown <= 0
  ) {
    ai.retreatCooldown = 8;
    setAIState(ai, 'retreat');
    return;
  }

  if (ai.state === 'retreat') {
    const recovered = hpRatio > profile.retreatHp + 0.08;
    if (recovered || ai.stateTimer > 3 || ai.distance > 26) {
      setAIState(ai, ai.hasLOS ? 'attack' : 'chase');
    }
    return;
  }

  if (ai.hasLOS) {
    setAIState(ai, ai.distance <= profile.fireRange ? 'attack' : 'chase');
    return;
  }

  if (ai.state === 'attack' || ai.state === 'chase') {
    if (ai.lostTimer > 0.6) setAIState(ai, 'search');
    return;
  }

  if (ai.state === 'search') {
    const reachedLastSeen =
      Math.hypot(transform.x - ai.lastSeenX, transform.z - ai.lastSeenZ) < 2;

    if (
      (reachedLastSeen && ai.stateTimer > 1.2)
      || ai.lostTimer > 5
      || ai.stateTimer > 6
    ) {
      setAIState(ai, 'patrol');
    }
  }
}
