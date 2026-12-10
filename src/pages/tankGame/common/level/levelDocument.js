import { DEFAULT_DIFFICULTY, resolveDifficulty } from '../difficulty.js';

const ENEMY_SPAWNS = [
  { x: -14, z: -6, yaw: 0.61 },
  { x: 14, z: -6, yaw: -0.61 },
  { x: 0, z: -15, yaw: 0 },
  { x: 9, z: -16, yaw: -0.35 },
];

/**
 * 显式关卡模板。
 * 每个难度直接声明波次、兵种、出生点和间隔，不再由 composition 自动切片。
 */
const LEVEL_TEMPLATES = {
  recruit: {
    id: 'arena-recruit',
    name: '新兵训练场',
    introDuration: 1.5,
    intermissionDuration: 5,
    waves: [
      {
        label: '第 1 波 · 侦察接触',
        composition: ['scout', 'scout'],
        spawns: [0, 1],
        spawnInterval: 0.45,
      },
      {
        label: '第 2 波 · 掩体推进',
        composition: ['heavy', 'scout'],
        spawns: [2, 3],
        spawnInterval: 0.5,
      },
    ],
  },

  veteran: {
    id: 'arena-veteran',
    name: '废弃车站',
    introDuration: 1.5,
    intermissionDuration: 3,
    waves: [
      {
        label: '第 1 波 · 侦察接触',
        composition: ['scout', 'scout'],
        spawns: [0, 1],
        spawnInterval: 0.4,
      },
      {
        label: '第 2 波 · 掩体推进',
        composition: ['heavy', 'scout'],
        spawns: [2, 3],
        spawnInterval: 0.5,
      },
      {
        label: '第 3 波 · 远程压制',
        composition: ['sniper', 'scout'],
        spawns: [2, 0],
        spawnInterval: 0.6,
      },
    ],
  },

  ace: {
    id: 'arena-ace',
    name: '王牌战场',
    introDuration: 1.2,
    intermissionDuration: 2,
    waves: [
      {
        label: '第 1 波 · 侦察接触',
        composition: ['scout', 'scout'],
        spawns: [0, 1],
        spawnInterval: 0.35,
      },
      {
        label: '第 2 波 · 掩体推进',
        composition: ['heavy', 'scout'],
        spawns: [2, 3],
        spawnInterval: 0.45,
      },
      {
        label: '第 3 波 · 远程压制',
        composition: ['sniper', 'scout'],
        spawns: [2, 0],
        spawnInterval: 0.5,
      },
      {
        label: '第 4 波 · 王牌登场',
        composition: ['heavy', 'sniper', 'scout', 'scout'],
        spawns: [0, 1, 2, 3],
        spawnInterval: 0.35,
      },
    ],
  },
};

/**
 * 根据难度生成显式 LevelDocument。
 * 后续地图/波次编辑器只需要产出同样结构的文档，运行时架构不用改。
 */
export function buildLevelDocument(
  difficulty = resolveDifficulty(DEFAULT_DIFFICULTY),
) {
  const template = LEVEL_TEMPLATES[difficulty.id] ?? LEVEL_TEMPLATES.veteran;
  const waves = template.waves.map((wave, index) => ({
    ...wave,
    id: `wave-${index + 1}`,
  }));

  const phases = [
    {
      id: 'intro',
      type: 'wait',
      label: '部署',
      duration: template.introDuration,
      next: waves.length ? 'wave-1' : 'victory',
    },
  ];

  waves.forEach((wave, index) => {
    const waveId = `wave-${index + 1}`;
    const next = index < waves.length - 1
      ? `intermission-${index + 1}`
      : 'victory';

    phases.push({
      id: waveId,
      type: 'wave',
      label: wave.label,
      wave,
      next,
    });

    if (index < waves.length - 1) {
      phases.push({
        id: `intermission-${index + 1}`,
        type: 'wait',
        label: '休整',
        duration: template.intermissionDuration,
        next: `wave-${index + 2}`,
      });
    }
  });

  phases.push({
    id: 'victory',
    type: 'end',
    label: '区域清除',
    result: 'victory',
  });

  return {
    version: 1,
    id: template.id,
    name: template.name,
    spawns: {
      player: { x: 0, z: 14, yaw: Math.PI },
      enemies: ENEMY_SPAWNS,
    },
    phases,
    enemyCount: waves.reduce(
      (total, wave) => total + wave.composition.length,
      0,
    ),
  };
}
