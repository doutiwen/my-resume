import { describe, it, expect } from 'vitest';
import { buildBridges, BRIDGE_RAILING } from '../bridges.js';

/** 东西向河道：中心线 z=0，水面半宽 50m */
const river = {
  id: 'river-main',
  centerline: [
    [-1000, 0],
    [-500, 0],
    [0, 0],
    [500, 0],
    [1000, 0],
  ],
  halfWidth: 50,
  bankWidth: 20,
  waterLevel: { sampleLevel: () => 5 },
};

/** 南北向跨河桥，桥面中段起拱 */
const bridgeRoad = {
  id: 'road-bridge',
  from: 'n-south',
  to: 'n-north',
  level: 'collector',
  templateId: 'collector',
  width: 26,
  bridge: true,
  centerline: [
    [0, 6, -150],
    [0, 6.5, -75],
    [0, 7, 0],
    [0, 6.5, 75],
    [0, 6, 150],
  ],
};

const terrain = { sampleHeight: () => -8 };
const riverField = { sampleDistance: (x, z) => Math.abs(z) };

function build() {
  return buildBridges({
    roads: [bridgeRoad],
    terrain,
    rivers: [river],
    riverField,
  });
}

describe('桥梁结构与驳岸', () => {
  it('每座桥产出桥面、桥墩、桥台、栏杆与驳岸', () => {
    const data = build();

    expect(data.decks).toHaveLength(1);
    expect(data.piers.length).toBeGreaterThan(1);
    expect(data.abutments).toHaveLength(2);
    expect(data.posts.length).toBeGreaterThan(100);
    expect(data.revetments).toHaveLength(2);
  });

  it('桥墩只落在水面范围内，且从河床长到桥面下方', () => {
    const data = build();
    for (const pier of data.piers) {
      expect(Math.abs(pier.z)).toBeLessThan(river.halfWidth);
      // 墩底埋进河床 1.5m
      expect(pier.y).toBeCloseTo(-9.5, 5);
      // 墩顶不能顶穿桥面（桥面最高 7m，梁高 0.95m）
      expect(pier.y + pier.height).toBeLessThan(7 - 0.8);
      expect(pier.height).toBeGreaterThan(2.5);
    }
  });

  it('桥台位于水面范围之外，坐在岸坡上', () => {
    const data = build();
    for (const abutment of data.abutments) {
      expect(Math.abs(abutment.z)).toBeGreaterThan(river.halfWidth);
      expect(abutment.height).toBeGreaterThan(1);
    }
  });

  it('栏杆柱沿桥面两侧连续布置，偏移一致', () => {
    const data = build();
    const expected = 26 / 2 - BRIDGE_RAILING.inset;
    for (const post of data.posts) {
      expect(Math.abs(post.x)).toBeCloseTo(expected, 3);
      // 桥面有起拱：栏杆柱底落在 6m（岸侧）~7m（跨中）之间的人行道面上
      expect(post.y).toBeGreaterThanOrEqual(6 + BRIDGE_RAILING.lift - 1e-6);
      expect(post.y).toBeLessThanOrEqual(7 + BRIDGE_RAILING.lift + 1e-6);
      expect(post.height).toBe(BRIDGE_RAILING.postHeight);
    }
  });

  it('驳岸沿河两侧生成，顶高于底', () => {
    const data = build();
    expect(data.revetments.map((item) => item.side).sort()).toEqual([-1, 1]);
    for (const item of data.revetments) {
      expect(item.points.length).toBe(river.centerline.length);
      for (const point of item.points) {
        expect(point.top).toBeGreaterThan(point.bottom);
      }
    }
  });

  it('没有桥梁道路时输出为空结构', () => {
    const data = buildBridges({
      roads: [{ ...bridgeRoad, bridge: false }],
      terrain,
      rivers: [river],
      riverField,
    });
    expect(data.decks).toHaveLength(0);
    expect(data.piers).toHaveLength(0);
    expect(data.posts).toHaveLength(0);
    expect(data.abutments).toHaveLength(0);
  });
});
