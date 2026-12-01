import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { geodesicArea, geodesicLength } from '../geodesic.js';
import { isValid } from '../normalize.js';

/** 生成规则网格上的小矩形，用于批量度量 */
function buildGrid(count) {
  const polygons = [];
  const side = Math.ceil(Math.sqrt(count));
  for (let row = 0; row < side; row += 1) {
    for (let col = 0; col < side; col += 1) {
      if (polygons.length >= count) break;
      const x = 100 + col * 0.1;
      const y = 25 + row * 0.1;
      polygons.push({
        type: 'Polygon',
        coordinates: [[[x, y], [x + 0.09, y], [x + 0.09, y + 0.09], [x, y + 0.09], [x, y]]],
      });
    }
  }
  return polygons;
}

/** 演示页真正渲染的省级数据；用它做真实数据校验，避免再维护一份独立的云南副本 */
const PROVINCE_FILE = path.resolve(
  process.cwd(),
  'src/pages/gisMap/common/data/china-provinces.json'
);

/** 从省级数据里取出云南省要素 */
function loadYunnan() {
  const raw = JSON.parse(fs.readFileSync(PROVINCE_FILE, 'utf8'));
  return raw.features.find((feature) => feature.properties?.name === '云南省');
}

describe('H 组：批量性能与真实数据校验', () => {
  it('H1 1000 个面的测地面积批处理耗时可接受', () => {
    const polygons = buildGrid(1000);
    const start = performance.now();
    let total = 0;
    for (const polygon of polygons) total += geodesicArea(polygon);
    const cost = performance.now() - start;

    expect(total).toBeGreaterThan(0);
    // 上限取 200ms：既能为实时统计留出余量，又不至于在慢机器上误报
    expect(cost).toBeLessThan(200);
  });

  it('H2 真实数据：云南省边界面积与实际相符（±10%）', () => {
    const geometry = loadYunnan().geometry;

    expect(isValid(geometry).valid).toBe(true);

    // 云南省实际面积约 39.41 万平方公里，数据为简化版，允许 10% 偏差
    const areaKm2 = geodesicArea(geometry) / 1e6;
    expect(areaKm2).toBeGreaterThan(394100 * 0.9);
    expect(areaKm2).toBeLessThan(394100 * 1.1);
  });

  it('H3 真实数据：边界周长量级合理', () => {
    const geometry = loadYunnan().geometry;
    // 云南边界周长约 4000 公里量级，允许较大浮动
    const perimeterKm = geodesicLength(geometry) / 1000;
    expect(perimeterKm).toBeGreaterThan(2000);
    expect(perimeterKm).toBeLessThan(12000);
  });
});
