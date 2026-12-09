import { describe, it, expect } from 'vitest';
import {
  assignLandUse,
  LAND_USE_ORDER,
  LAND_USE,
} from '../landUse.js';
import { buildBuildings } from '../buildings.js';

/** 生成一个逆时针方形地块 */
function squareLot(id, cx, cz, size = 30) {
  const h = size / 2;
  return {
    id,
    blockId: 'block-0',
    polygon: [
      [cx - h, cz - h],
      [cx + h, cz - h],
      [cx + h, cz + h],
      [cx - h, cz + h],
    ],
    elevation: 10,
    bedrockBottom: 0,
    area: size * size,
  };
}

/** 在 1km 范围内铺一张 10×10 的地块网格 */
function buildGridLots() {
  const lots = [];
  for (let i = 0; i < 10; i++) {
    for (let j = 0; j < 10; j++) {
      lots.push(squareLot(`lot-${i}-${j}`, -450 + i * 100, -450 + j * 100));
    }
  }
  return lots;
}

describe('用地性质分配', () => {
  it('每个地块都拿到合法用地代码，数量与比例自洽', () => {
    const lots = buildGridLots();
    const { stats } = assignLandUse({ lots, halfSize: 1000, seed: 20261208 });

    const total = LAND_USE_ORDER.reduce((sum, code) => sum + stats.counts[code], 0);
    expect(total).toBe(lots.length);
    expect(lots.every((lot) => LAND_USE_ORDER.includes(lot.landUse))).toBe(true);

    const ratioSum = LAND_USE_ORDER.reduce((sum, code) => sum + stats.ratios[code], 0);
    expect(ratioSum).toBeCloseTo(1, 10);
    // 五类用地在 100 块地里都应出现，否则说明权重把某一类挤没了
    expect(LAND_USE_ORDER.every((code) => stats.counts[code] > 0)).toBe(true);
  });

  it('同种子完全可复现，换种子会改变分配', () => {
    const a = buildGridLots();
    const b = buildGridLots();
    const c = buildGridLots();

    assignLandUse({ lots: a, halfSize: 1000, seed: 42 });
    assignLandUse({ lots: b, halfSize: 1000, seed: 42 });
    assignLandUse({ lots: c, halfSize: 1000, seed: 43 });

    const seqA = a.map((lot) => lot.landUse).join('');
    const seqB = b.map((lot) => lot.landUse).join('');
    const seqC = c.map((lot) => lot.landUse).join('');

    expect(seqA).toBe(seqB);
    expect(seqA).not.toBe(seqC);
  });

  it('绿地地块不生成建筑，且不计入闲置地块', () => {
    const lots = buildGridLots();
    // 一半强制绿地，保证过滤逻辑一定被执行
    lots.forEach((lot, index) => {
      lot.landUse = index % 2 === 0 ? LAND_USE.GREEN : LAND_USE.RESIDENTIAL;
    });
    const greenIds = new Set(
      lots.filter((lot) => lot.landUse === LAND_USE.GREEN).map((lot) => lot.id)
    );

    const { buildings, stats } = buildBuildings({ lots, halfSize: 1000, seed: 7 });

    expect(buildings.every((building) => !greenIds.has(building.lotId))).toBe(true);
    expect(stats.skippedGreenLotCount).toBe(greenIds.size);
  });
});
