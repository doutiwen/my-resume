import { describe, it, expect } from 'vitest';
import { createCityDataSource } from '../dataSource.js';
import {
  serializeCity,
  hydrateCity,
  collectTransferables,
} from '../cityTransport.js';

describe('城市数据 Worker 传输', () => {
  const city = createCityDataSource({ seed: 20261208 }).generateTile({ tileId: 'tile-0' });
  const payload = serializeCity(city);
  const hydrated = hydrateCity(payload);

  it('快照里不含任何采样函数，只剩可结构化克隆的数据', () => {
    expect(typeof payload.terrain.sampleHeight).toBe('undefined');
    expect(typeof payload.riverField.sampleDistance).toBe('undefined');
    expect(typeof payload.rivers[0].waterLevel.sampleLevel).toBe('undefined');
    expect(payload.suitability).toBeUndefined();
    expect(payload.terrain.heights).toBeInstanceOf(Float32Array);
    expect(payload.riverField.dist).toBeInstanceOf(Float32Array);
  });

  it('重建后的地形、距离场与水位采样与原对象逐位一致', () => {
    const points = [
      [0, 0],
      [-400, 120],
      [350, -220],
      [820, 610],
    ];

    for (const [x, z] of points) {
      expect(hydrated.terrain.sampleHeight(x, z)).toBe(city.terrain.sampleHeight(x, z));
      expect(hydrated.terrain.sampleSlope(x, z)).toBe(city.terrain.sampleSlope(x, z));
      expect(hydrated.riverField.sampleDistance(x, z)).toBe(
        city.riverField.sampleDistance(x, z)
      );
      expect(hydrated.riverField.sampleAlong(x, z)).toBe(
        city.riverField.sampleAlong(x, z)
      );
    }

    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      expect(hydrated.rivers[0].waterLevel.sampleLevel(t)).toBe(
        city.rivers[0].waterLevel.sampleLevel(t)
      );
    }
  });

  it('重建后的生成结果数量与统计完全一致', () => {
    expect(hydrated.buildings.length).toBe(city.buildings.length);
    expect(hydrated.lots.length).toBe(city.lots.length);
    expect(hydrated.roads.length).toBe(city.roads.length);
    expect(hydrated.vegetation.trees.length).toBe(city.vegetation.trees.length);
    expect(hydrated.bridges.piers.length).toBe(city.bridges.piers.length);
    expect(hydrated.stats.landUseCounts).toEqual(city.stats.landUseCounts);
  });

  it('转移列表覆盖高度场与两张距离场', () => {
    expect(collectTransferables(payload)).toHaveLength(3);
  });
});
