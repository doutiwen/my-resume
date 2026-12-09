import { describe, it, expect } from 'vitest';
import { buildVegetation } from '../vegetation.js';

/** 一条东西向支路（12m 宽，两侧 2.5m 人行道） */
function straightRoad({ id = 'road-0', z = 0, bridge = false } = {}) {
  return {
    id,
    from: `${id}-a`,
    to: `${id}-b`,
    level: 'local',
    templateId: 'local',
    width: 12,
    bridge,
    centerline: [
      [-100, 20, z],
      [0, 20, z],
      [100, 20, z],
    ],
  };
}

/** 位于人行道上的建筑，用于验证树的建筑避让 */
const buildingOnSidewalk = {
  center: [20, 4.6],
  width: 12,
  depth: 5,
  rotation: 0,
  height: 20,
  baseY: 20,
};

/** 40×40 的绿地地块，中心在 (0, 60) */
const greenLot = {
  id: 'lot-green',
  blockId: 'block-0',
  landUse: 'G',
  elevation: 30,
  bedrockBottom: 0,
  area: 1600,
  polygon: [
    [-20, 40],
    [20, 40],
    [20, 80],
    [-20, 80],
  ],
};

function insideBuilding(building, x, z) {
  const dx = x - building.center[0];
  const dz = z - building.center[1];
  const cos = Math.cos(building.rotation);
  const sin = Math.sin(building.rotation);
  const localX = dx * cos - dz * sin;
  const localZ = dx * sin + dz * cos;
  return (
    Math.abs(localX) < building.width / 2 && Math.abs(localZ) < building.depth / 2
  );
}

describe('植被与街具落位', () => {
  const build = () =>
    buildVegetation({
      roads: [straightRoad(), straightRoad({ id: 'road-bridge', z: 200, bridge: true })],
      lots: [greenLot],
      buildings: [buildingOnSidewalk],
      seed: 20261208,
    });

  it('行道树落在人行道带内，路灯也在人行道上', () => {
    const { trees, lights } = build();
    const streetTrees = trees.filter((tree) => tree.kind === 'street');
    expect(streetTrees.length).toBeGreaterThan(10);
    expect(lights.length).toBeGreaterThan(3);

    // 人行道带：距中心线 3.5m（路缘）~6m（外边缘）
    for (const tree of streetTrees) {
      const lateral = Math.abs(tree.z);
      expect(lateral).toBeGreaterThan(3.4);
      expect(lateral).toBeLessThan(6.1);
    }
    for (const light of lights) {
      const lateral = Math.abs(light.z);
      expect(lateral).toBeGreaterThan(3.4);
      expect(lateral).toBeLessThan(6.1);
    }
  });

  it('建筑轮廓内的树位被跳过，不允许树穿墙', () => {
    const { trees } = build();
    const inside = trees.filter((tree) => insideBuilding(buildingOnSidewalk, tree.x, tree.z));
    expect(inside).toHaveLength(0);
  });

  it('桥面不种树、不立灯', () => {
    const { trees, lights } = build();
    expect(trees.filter((tree) => tree.roadId === 'road-bridge')).toHaveLength(0);
    expect(lights.filter((light) => light.roadId === 'road-bridge')).toHaveLength(0);
  });

  it('公园树只落在绿地地块内，且坐在台地面上', () => {
    const { trees } = build();
    const parkTrees = trees.filter((tree) => tree.kind === 'park');
    expect(parkTrees.length).toBeGreaterThan(0);

    for (const tree of parkTrees) {
      expect(tree.lotId).toBe(greenLot.id);
      expect(tree.x).toBeGreaterThanOrEqual(-20);
      expect(tree.x).toBeLessThanOrEqual(20);
      expect(tree.z).toBeGreaterThanOrEqual(40);
      expect(tree.z).toBeLessThanOrEqual(80);
      // 台地面 + 2cm 防共面偏移
      expect(tree.y).toBeCloseTo(30.02, 5);
    }
  });

  it('同种子结果完全一致', () => {
    const a = build();
    const b = build();
    expect(a.trees.length).toBe(b.trees.length);
    expect(a.lights.length).toBe(b.lights.length);
    expect(a.trees[0]).toEqual(b.trees[0]);
  });
});
