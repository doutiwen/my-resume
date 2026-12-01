import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { createSpatialIndex, extractIndexItems } from '../createSpatialIndex.js';
import { bboxIntersects } from '../bbox.js';
import { intersects } from '../../geo/relation.js';
import { normalize } from '../../geo/normalize.js';

/** 线性同余随机数，保证用例可复现 */
function createRandom(seed) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

const asc = (list) => list.slice().sort((a, b) => a - b);

/** 生成带属性 id 的规则面要素，用于索引比对 */
function buildFeatures(size) {
  const features = [];
  const random = createRandom(20241201);
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      const x = 100 + col * 0.1 + random() * 0.01;
      const y = 25 + row * 0.1 + random() * 0.01;
      features.push({
        id: row * size + col,
        geometry: {
          type: 'Polygon',
          coordinates: [[[x, y], [x + 0.08, y], [x + 0.08, y + 0.08], [x, y + 0.08], [x, y]]],
        },
      });
    }
  }
  return features;
}

describe('K 组：索引层与 geo 层集成', () => {
  const features = buildFeatures(20); // 400 个面
  const items = features.map((f) => ({ id: f.id, bbox: extractIndexItems([f])[0].bbox }));

  it('K1 索引项只保存 bbox 与 id', () => {
    const extracted = extractIndexItems(features);
    expect(extracted.length).toBe(400);
    expect(Object.keys(extracted[0]).sort()).toEqual(['bbox', 'id']);
  });

  it('K2 候选集与暴力包围盒筛选完全一致', () => {
    const index = createSpatialIndex(features);
    const random = createRandom(7);
    for (let i = 0; i < 50; i += 1) {
      const x = 100 + random() * 1.8;
      const y = 25 + random() * 1.8;
      const query = [x, y, x + 0.3, y + 0.3];
      const expected = items
        .filter((item) => bboxIntersects(item.bbox, query))
        .map((item) => item.id);
      expect(asc(index.search(query))).toEqual(asc(expected));
    }
  });

  it('K3 索引粗筛 + 精确几何判定 = 全量精确判定', () => {
    const index = createSpatialIndex(features);
    const geometryById = new Map(features.map((f) => [f.id, normalize(f.geometry)]));
    const queryPolygon = {
      type: 'Polygon',
      coordinates: [[[100.5, 25.5], [101.2, 25.5], [101.2, 26.2], [100.5, 26.2], [100.5, 25.5]]],
    };
    const queryBBox = [100.5, 25.5, 101.2, 26.2];

    const candidates = index.search(queryBBox);
    const exactFromCandidates = candidates.filter((id) => intersects(geometryById.get(id), queryPolygon));
    const exactBruteForce = features.filter((f) => intersects(f.geometry, queryPolygon)).map((f) => f.id);

    expect(exactFromCandidates.length).toBeGreaterThan(0);
    expect(asc(exactFromCandidates)).toEqual(asc(exactBruteForce));
    // 粗筛应当确实减少了候选量
    expect(candidates.length).toBeLessThan(features.length);
  });

  it('K4 自动选型：面要素走 R-tree，点要素走格网', () => {
    const polygonIndex = createSpatialIndex(features);
    expect(polygonIndex.kind).toBe('rtree');

    const points = Array.from({ length: 50 }, (_, i) => ({
      id: i,
      geometry: { type: 'Point', coordinates: [100 + i * 0.01, 25] },
    }));
    expect(createSpatialIndex(points).kind).toBe('grid');
  });

  it('K5 显式指定索引类型时以调用方为准', () => {
    expect(createSpatialIndex(features, { type: 'grid' }).kind).toBe('grid');
  });

  it('K6 点击拾取：nearest 返回最近的要素', () => {
    const index = createSpatialIndex(features);
    const target = features[123];
    const center = extractIndexItems([target])[0].bbox;
    const hit = index.nearest([(center[0] + center[2]) / 2, (center[1] + center[3]) / 2], 1);
    expect(hit[0].id).toBe(target.id);
  });

  it('K7 真实数据：省级数据可入索引并命中', () => {
    const file = path.resolve(
      process.cwd(),
      'src/pages/gisMap/common/data/china-provinces.json'
    );
    const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
    const yunnanIndex = raw.features.findIndex(
      (feature) => feature.properties?.name === '云南省'
    );

    const index = createSpatialIndex(raw);
    expect(index.size).toBe(raw.features.length);

    const bbox = extractIndexItems(raw)[yunnanIndex].bbox;
    expect(index.search(bbox)).toContain(yunnanIndex);
    // 昆明附近应能命中云南省
    expect(index.nearest([102.71, 25.04], 1)[0].id).toBe(yunnanIndex);
  });
});

describe('L 组：索引性能', () => {
  it('L1 批量构建 5000 个条目耗时可接受', () => {
    const items = [];
    for (let i = 0; i < 5000; i += 1) {
      const x = (i % 100) * 0.1;
      const y = Math.floor(i / 100) * 0.1;
      items.push({ id: i, bbox: [x, y, x + 0.05, y + 0.05] });
    }
    const start = performance.now();
    const index = createSpatialIndex(null, { items, type: 'rtree' });
    const cost = performance.now() - start;

    expect(index.size).toBe(5000);
    expect(cost).toBeLessThan(500);
  });

  it('L2 1000 次范围查询耗时可接受', () => {
    const items = [];
    for (let i = 0; i < 5000; i += 1) {
      const x = (i % 100) * 0.1;
      const y = Math.floor(i / 100) * 0.1;
      items.push({ id: i, bbox: [x, y, x + 0.05, y + 0.05] });
    }
    const index = createSpatialIndex(null, { items, type: 'rtree' });

    const start = performance.now();
    let hits = 0;
    for (let i = 0; i < 1000; i += 1) {
      hits += index.search([(i % 10) * 0.5, 0, (i % 10) * 0.5 + 0.3, 0.3]).length;
    }
    const cost = performance.now() - start;

    expect(hits).toBeGreaterThan(0);
    expect(cost).toBeLessThan(200);
  });
});
