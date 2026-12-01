/**
 * 算子层测试夹具
 * 用规则网格构造"行政区"，便于手工核对面积与分组结果
 */
import { createLayer } from '../layer.js';

/** 构造矩形面要素 */
export function rectangle(minX, minY, maxX, maxY) {
  return {
    type: 'Polygon',
    coordinates: [[[minX, minY], [maxX, minY], [maxX, maxY], [minX, maxY], [minX, minY]]],
  };
}

/**
 * 3 列 × 2 行的行政区网格，每个 1°×1°
 * 下排 region = 'south'，上排 region = 'north'
 */
export function buildDistricts() {
  const features = [];
  for (let row = 0; row < 2; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      const x = 100 + col;
      const y = 25 + row;
      features.push({
        id: `D${col + 1}${row + 1}`,
        geometry: rectangle(x, y, x + 1, y + 1),
        properties: {
          name: `区${col + 1}-${row + 1}`,
          region: row === 0 ? 'south' : 'north',
        },
      });
    }
  }
  return features;
}

/** 两个大区，各覆盖一整排行政区（行政区横向到 x=103） */
export function buildCities() {
  return [
    { id: 'city-south', geometry: rectangle(100, 25, 103, 26), properties: { name: '南区' } },
    { id: 'city-north', geometry: rectangle(100, 26, 103, 27), properties: { name: '北区' } },
  ];
}

/**
 * 嵌在每个行政区内部的方块，四周留 0.25° 余量
 * 用于验证「缓冲后再叠加」的链路：缓冲不会跨到相邻要素里，结果数量可预期
 */
export function buildInsetCities() {
  const cities = [];
  for (let row = 0; row < 2; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      const x = 100 + col;
      const y = 25 + row;
      cities.push({
        id: `inset-${col}-${row}`,
        geometry: rectangle(x + 0.25, y + 0.25, x + 0.75, y + 0.75),
        properties: { name: row === 0 ? '南区' : '北区' },
      });
    }
  }
  return cities;
}

export const districtLayer = () => createLayer(buildDistricts());
export const cityLayer = () => createLayer(buildCities());
