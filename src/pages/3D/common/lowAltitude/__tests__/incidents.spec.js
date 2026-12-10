import { describe, it, expect, beforeAll } from 'vitest';
import { createCityDataSource, DEFAULT_CITY_OPTIONS } from '../../data/dataSource.js';
import { createLowAltitudeNetwork } from '../network.js';
import {
  createTemporaryNoFlyZone,
  createTemporaryAltitudeLimit,
  createStationFailureIncident,
  toIncidentOptions,
  diffNetworks,
} from '../incidents.js';
import { suggestRemedies } from '../remedies.js';

/** 固定种子，事件与整改的断言都建立在同一座城市上 */
function buildCity() {
  const source = createCityDataSource({ seed: DEFAULT_CITY_OPTIONS.seed });
  return source.generateTile({ tileId: 'tile-0' });
}

describe('低空事件与整改', () => {
  let city;
  let baseline;

  beforeAll(() => {
    city = buildCity();
    baseline = createLowAltitudeNetwork(city);
  });

  it('临时禁飞区落在航路中段，且位置可复现', () => {
    const first = createTemporaryNoFlyZone(baseline, city);
    const second = createTemporaryNoFlyZone(baseline, city);

    expect(first).toMatchObject({ type: 'noFly', radius: 120 });
    expect(first.x).toBe(second.x);
    expect(first.z).toBe(second.z);
  });

  it('临时禁飞区不减少需求点，航路自动绕行', () => {
    const incident = createTemporaryNoFlyZone(baseline, city);
    const after = createLowAltitudeNetwork(city, { incidents: toIncidentOptions(incident) });

    // 需求是"事件前就存在的事实"，不能因为临时管制而消失
    expect(after.demand.length).toBe(baseline.demand.length);
    expect(after.noFlyZones.length).toBe(baseline.noFlyZones.length + 1);
    expect(after.approval.rejectedCount).toBe(baseline.approval.rejectedCount);

    const impact = diffNetworks(baseline, after);
    expect(impact.rerouted.length).toBeGreaterThan(0);
  });

  it('起降点失效后网络不再引用该站', () => {
    const incident = createStationFailureIncident(baseline);
    expect(incident.routeCount).toBeGreaterThan(0);

    const after = createLowAltitudeNetwork(city, { incidents: toIncidentOptions(incident) });

    expect(after.stations.length).toBe(baseline.stations.length - 1);
    expect(after.stations.some((station) => station.id === incident.stationId)).toBe(false);
    expect(after.routes.some((route) => route.stationId === incident.stationId)).toBe(false);
  });

  it('事件 diff 能区分改线、状态变化与不变', () => {
    const incident = createTemporaryNoFlyZone(baseline, city);
    const after = createLowAltitudeNetwork(city, { incidents: toIncidentOptions(incident) });
    const impact = diffNetworks(baseline, after);

    expect(impact.rerouted.length).toBeGreaterThan(0);
    expect(impact.summary).toContain('改线');
    expect(impact.metricDeltas.coverage).toBeCloseTo(0, 5);
  });

  it('起降点失效能给出加站建议，且建议只保留有改善的候选', () => {    const incident = createStationFailureIncident(baseline);
    const after = createLowAltitudeNetwork(city, { incidents: toIncidentOptions(incident) });
    const options = {
      stationCount: baseline.options.stationCount,
      layerAGL: baseline.options.layerAGL,
      demandCount: baseline.options.demandCount,
    };

    const first = suggestRemedies(city, options, incident, after);
    const second = suggestRemedies(city, options, incident, after);

    expect(first.length).toBeGreaterThan(0);
    expect(first.length).toBeLessThanOrEqual(2);
    expect(first.map((item) => item.label)).toEqual(second.map((item) => item.label));

    for (const suggestion of first) {
      const improves =
        suggestion.delta.rejectedCount < 0 ||
        suggestion.delta.coverage > 0.01 ||
        (suggestion.delta.avgMinutes < -0.1 && suggestion.delta.coverage >= -0.005);
      expect(improves).toBe(true);
    }
  });

  it('临时限高区只约束低层，升到 120m 恢复覆盖', () => {
    const incident = createTemporaryAltitudeLimit(baseline, city);
    const low = createLowAltitudeNetwork(city, { incidents: toIncidentOptions(incident) });

    expect(low.noFlyZones.length).toBe(baseline.noFlyZones.length + 1);
    expect(low.approval.rejectedCount).toBeGreaterThan(baseline.approval.rejectedCount);
    expect(low.metrics.coverage).toBeLessThan(baseline.metrics.coverage);

    const high = createLowAltitudeNetwork(city, {
      layerAGL: 120,
      incidents: toIncidentOptions(incident),
    });
    const highBase = createLowAltitudeNetwork(city, { layerAGL: 120 });

    // 超过 maxAGL 后限高区不再进入网络，覆盖率恢复
    expect(high.noFlyZones.length).toBe(highBase.noFlyZones.length);
    expect(high.metrics.coverage).toBe(1);
  });

  it('临时限高区能给出升高度层建议', () => {
    const incident = createTemporaryAltitudeLimit(baseline, city);
    const low = createLowAltitudeNetwork(city, { incidents: toIncidentOptions(incident) });
    const options = {
      stationCount: baseline.options.stationCount,
      layerAGL: baseline.options.layerAGL,
      demandCount: baseline.options.demandCount,
    };

    const suggestions = suggestRemedies(city, options, incident, low);
    const heightSuggestion = suggestions.find((item) => item.options.layerAGL === 120);

    expect(heightSuggestion).toBeTruthy();
    expect(heightSuggestion.delta.rejectedCount).toBeLessThan(0);
    expect(heightSuggestion.delta.coverage).toBeGreaterThan(0);
  });
});
