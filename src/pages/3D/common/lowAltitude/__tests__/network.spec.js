import { describe, it, expect, beforeAll } from 'vitest';
import { createCityDataSource, DEFAULT_CITY_OPTIONS } from '../../data/dataSource.js';
import { createLowAltitudeNetwork } from '../network.js';

/** 固定种子，保证网络形状可复现 */
function buildCity() {
  const source = createCityDataSource({ seed: DEFAULT_CITY_OPTIONS.seed });
  return source.generateTile({ tileId: 'tile-0' });
}

describe('低空物流网络', () => {
  let city;

  beforeAll(() => {
    city = buildCity();
  });

  it('输出需求、起降点、航路、禁飞区与审批结果', () => {
    const network = createLowAltitudeNetwork(city);

    expect(network.demand.length).toBeGreaterThan(0);
    expect(network.demand.length).toBeLessThanOrEqual(24);
    expect(network.stations.length).toBeGreaterThan(0);
    expect(network.stations.length).toBeLessThanOrEqual(3);
    expect(network.routes.length).toBe(network.demand.length);
    expect(network.noFlyZones.length).toBeGreaterThan(0);

    expect(network.metrics.coverage).toBeGreaterThanOrEqual(0);
    expect(network.metrics.coverage).toBeLessThanOrEqual(1);
    expect(network.metrics.avgMinutes).toBeGreaterThanOrEqual(0);
    expect(['approved', 'conditional', 'rejected']).toContain(network.approval.status);
  });

  it('同一输入得到同一张网络', () => {
    const options = { demandCount: 16, stationCount: 3 };
    const first = createLowAltitudeNetwork(city, options);
    const second = createLowAltitudeNetwork(city, options);

    expect(first.demand.map((point) => [point.x, point.z])).toEqual(
      second.demand.map((point) => [point.x, point.z])
    );
    expect(first.stations.map((station) => [station.x, station.z])).toEqual(
      second.stations.map((station) => [station.x, station.z])
    );
    expect(first.routes.map((route) => route.length)).toEqual(
      second.routes.map((route) => route.length)
    );
  });

  it('通过的航路不穿越禁飞区', () => {
    const network = createLowAltitudeNetwork(city);

    for (const route of network.routes) {
      if (route.status === 'rejected' || !route.path) continue;
      for (const zone of network.noFlyZones) {
        for (const point of route.path) {
          const distance = Math.hypot(point.x - zone.x, point.z - zone.z);
          expect(distance).toBeGreaterThanOrEqual(zone.radius - 1);
        }
      }
    }
  });

  it('航路首尾落在起降点与需求点附近，且坪面高度正确', () => {
    const network = createLowAltitudeNetwork(city);
    const route = network.routes.find((item) => item.path);
    expect(route).toBeTruthy();

    const station = network.stations.find((item) => item.id === route.stationId);
    const demand = network.demand.find((item) => item.id === route.demandId);

    const first = route.path[0];
    const last = route.path[route.path.length - 1];

    // 起降点可能被安全缓冲挤到相邻栅格，允许一格左右的偏差
    expect(Math.hypot(first.x - station.x, first.z - station.z)).toBeLessThan(30);
    expect(first.y).toBeCloseTo(station.padY, 3);
    expect(Math.hypot(last.x - demand.x, last.z - demand.z)).toBeLessThan(30);
    expect(last.y).toBeCloseTo(demand.groundY, 3);
  });

  it('降低离地高度会改变可飞空域与网络规模', () => {
    const network = createLowAltitudeNetwork(city, {
      layerAGL: 60,
      stationCount: 2,
      demandCount: 12,
    });

    expect(network.options.layerAGL).toBe(60);
    expect(network.demand.length).toBeLessThanOrEqual(12);
    expect(network.stations.length).toBeLessThanOrEqual(2);
    // 低层障碍更多，但网络仍应给出结果（允许有驳回）
    expect(network.routes.length).toBe(network.demand.length);
    expect(network.metrics.routeCount).toBe(network.routes.length);
  });
});
