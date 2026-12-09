/**
 * 数据源装配入口
 *
 * 这里是「双轨原则」的落点：
 *   - 权宜实现与真实实现并列，通过 provider 注入切换
 *   - 上层（渲染层、UI 层）只认这里产出的数据契约，不关心数据从哪来
 *
 * 可演进性约定：
 *   对外接口是 generateTile()，而不是「一次性生成全世界」。
 *   当前只有 1 个 tile 覆盖全部范围，未来接入分块调度时，
 *   只需在外部按 bounds 循环调用，无需改动生成逻辑。
 */

import { createTerrainProceduralProvider } from './providers/terrainProcedural.js';
import { createWaterwayProceduralProvider } from './providers/waterwayProcedural.js';
import { createWaterLevelDerivedProvider } from './providers/waterLevelDerived.js';
import { createRiverCarvingModifier } from './terrainModifiers/riverCarving.js';
import { deriveSeed } from '../generator/prng.js';
import { createSuitability } from '../generator/suitability.js';
import { createRoadNetwork } from '../generator/roadNetwork.js';
import { assignNodeElevations } from '../generator/elevation.js';
import { buildIntersections } from '../generator/intersections.js';
import { buildBlocks } from '../generator/blocks.js';
import { buildLots } from '../generator/lots.js';
import { buildBuildings, boostLandmarks } from '../generator/buildings.js';
import { buildRooftops } from '../generator/rooftops.js';
import { assignLandUse, LAND_USE_REAL_WORLD_NOTE } from '../generator/landUse.js';
import { buildVegetation, VEGETATION_REAL_WORLD_NOTE } from '../generator/vegetation.js';
import { buildBridges, BRIDGE_REAL_WORLD_NOTE } from '../generator/bridges.js';

export const DEFAULT_CITY_OPTIONS = {
  seed: 20261208,
  // 世界半径：1000 => 2km × 2km
  halfSize: 1000,
  // 地形每边顶点数
  resolution: 512,
  tileId: 'tile-0',
};

/**
 * 创建一个城市数据源
 * @param {object} options 覆盖 DEFAULT_CITY_OPTIONS，也可注入自定义 provider / modifier
 */
export function createCityDataSource(options = {}) {
  const config = { ...DEFAULT_CITY_OPTIONS, ...options };

  // 双轨切换点：替换下面任意一个 provider 即可切到真实数据方案
  const terrainProvider = config.terrainProvider || createTerrainProceduralProvider();
  const waterwayProvider = config.waterwayProvider || createWaterwayProceduralProvider();
  const waterLevelProvider = config.waterLevelProvider || createWaterLevelDerivedProvider();
  const terrainModifiers = config.terrainModifiers || [createRiverCarvingModifier()];

  /**
   * 生成单个分块
   * @param {object} [tileOptions]
   * @param {string} [tileOptions.tileId] 分块标识，参与种子派生
   * @param {number} [tileOptions.halfSize] 该分块的世界半径
   */
  function generateTile({ tileId = config.tileId, halfSize = config.halfSize } = {}) {
    const startTime = performance.now();

    // 同一 (主种子, tileId) 永远派生同一个种子，保证可复现
    const tileSeed = deriveSeed(config.seed, tileId);

    // ① 水系走向
    const rivers = waterwayProvider.getWaterways({
      halfSize,
      seed: tileSeed,
      riverParams: config.riverParams,
      tileId,
    });

    // ② 地形高度场
    let terrain = terrainProvider.getHeightField({
      halfSize,
      resolution: config.resolution,
      seed: tileSeed,
    });

    // ③ 地形修改器链（程序化时挖河谷，真实数据时不挖）
    let riverField = null;
    let carvedRivers = rivers;

    for (const modifier of terrainModifiers) {
      const result = modifier.apply(terrain, { rivers: carvedRivers });
      if (result.heightField) terrain = result.heightField;
      if (result.rivers) carvedRivers = result.rivers;
      if (result.riverField) riverField = result.riverField;
    }

    // ④ 若修改器没有产出水位（真实 DEM 路径），交给 waterLevelProvider
    carvedRivers = carvedRivers.map((river) => {
      if (river.waterLevel) return river;
      return {
        ...river,
        waterLevel: waterLevelProvider.getLevelProfile({ river, terrain }),
      };
    });

    // ⑤ 可用区判定：坡度、水面、边界
    const suitability = createSuitability({
      terrain,
      riverField,
      rivers: carvedRivers,
      halfSize,
      params: config.suitabilityParams,
    });

    // ⑥ 分级路网：只产出二维拓扑（节点 + 边），高程留给下一步
    const roadSeed = deriveSeed(tileSeed, 'roads');
    const network = createRoadNetwork({
      halfSize,
      seed: roadSeed,
      params: config.roadParams,
      suitability,
    });

    // ⑦ 节点高程统一 + 升维：一个节点只有一个 y，所有经过它的道路共用
    const { nodes, roads } = assignNodeElevations({
      nodes: network.nodes,
      edges: network.edges,
      terrain,
      params: config.elevationParams,
    });

    // ⑧ 交叉口补片：把各方向路面的边缘角点连成凸包，填掉路口中间的空洞
    const intersections = buildIntersections({
      nodes,
      roads,
      params: config.intersectionParams,
    });

    // ⑨ 街区：被四条道路围合的格子就是一个街区
    const blocks = buildBlocks({
      nodes,
      roads,
      maxIndex: network.maxIndex,
      size: network.size,
      terrain,
      params: config.blockParams,
    });

    // ⑩ 地块：街区内递归二分，同一街区的所有地块共用一块台地
    const lots = buildLots({
      blocks,
      seed: deriveSeed(tileSeed, 'lots'),
      params: config.lotParams,
    });

    // ⑪ 用地性质：控规分区 + 绿地识别。
    // 必须在建筑之前：绿地不放楼，建筑的层数与立面也按用地性质偏置
    const { stats: landUseStats } = assignLandUse({
      lots,
      halfSize,
      seed: deriveSeed(tileSeed, 'landuse'),
      riverField,
      rivers: carvedRivers,
      params: config.landUseParams,
    });

    // ⑫ 建筑体量：每个地块一栋楼（层数由中心度 + 噪声团块决定），映射到体量原型
    const { buildings, stats: buildingStats } = buildBuildings({
      lots,
      halfSize,
      seed: deriveSeed(tileSeed, 'buildings'),
      params: config.buildingParams,
    });

    // ⑬ 地标：从已生成的高楼里挑几栋再拔高，撑起天际线。
    // 必须在 ⑭ 之前：屋顶设备的可用屋面取决于最终原型（会被换成塔类原型）
    const landmarkCount = boostLandmarks({
      buildings,
      seed: deriveSeed(tileSeed, 'landmarks'),
      params: config.landmarkParams,
    });

    // ⑭ 屋顶设备：空调、水箱、电梯机房，贴在真实屋面上而不是建筑占位上
    const { props: rooftopProps, stats: rooftopStats } = buildRooftops({
      buildings,
      seed: deriveSeed(tileSeed, 'rooftops'),
      params: config.rooftopParams,
    });

    // ⑮ 植被与街具：行道树 / 公园树 / 路灯。
    // 只产出实例记录，不建几何；放在最后是因为它同时依赖道路（株距）
    // 与地块用地性质（绿地才撒公园树），与建筑生成没有先后约束
    const vegetation = buildVegetation({
      roads,
      lots,
      buildings,
      seed: deriveSeed(tileSeed, 'vegetation'),
      params: config.vegetationParams,
    });

    // ⑯ 桥梁结构与驳岸：桥墩 / 桥台 / 栏杆 / 护岸。
    // 依赖升维后的道路折线、开挖后的地形与水位曲线
    const bridges = buildBridges({
      roads,
      terrain,
      rivers: carvedRivers,
      riverField,
      params: config.bridgeParams,
    });

    const elapsedMs = performance.now() - startTime;
    const resolution = terrain.resolution;
    const maxHeight = buildings.reduce((max, b) => (b.height > max ? b.height : max), 0);
    const prototypeCount = new Set(buildings.map((b) => b.prototype)).size;

    return {
      seed: config.seed,
      tileSeed,
      tileId,
      bounds: { minX: -halfSize, minZ: -halfSize, maxX: halfSize, maxZ: halfSize },
      halfSize,
      terrain,
      rivers: carvedRivers,
      riverField,
      suitability,
      nodes,
      roads,
      intersections,
      blocks,
      lots,
      buildings,
      rooftopProps,
      vegetation,
      bridges,
      stats: {
        elapsedMs,
        vertexCount: terrain.heights.length,
        triangleCount: (resolution - 1) * (resolution - 1) * 2,
        riverCount: carvedRivers.length,
        nodeCount: nodes.length,
        roadCount: roads.length,
        bridgeCount: roads.filter((r) => r.bridge).length,
        junctionCount: intersections.length,
        blockCount: blocks.length,
        lotCount: lots.length,
        buildingCount: buildingStats.buildingCount,
        vacantLotCount: buildingStats.vacantLotCount,
        tooSmallLotCount: buildingStats.tooSmallLotCount,
        buildingPrototypeCount: prototypeCount,
        buildingMaxHeight: maxHeight,
        landmarkCount,
        rooftopPropCount: rooftopStats.rooftopPropCount,
        skippedGreenLotCount: buildingStats.skippedGreenLotCount,
        // 用地构成：数目、面积与面积占比（规划口径用面积占比）
        landUseCounts: landUseStats.counts,
        landUseAreas: landUseStats.areas,
        landUseRatios: landUseStats.ratios,
        treeCount: vegetation.stats.treeCount,
        streetTreeCount: vegetation.stats.streetTreeCount,
        parkTreeCount: vegetation.stats.parkTreeCount,
        streetLightCount: vegetation.stats.streetLightCount,
        pierCount: bridges.stats.pierCount,
        railingPostCount: bridges.stats.railingPostCount,
        abutmentCount: bridges.stats.abutmentCount,
        revetmentSegmentCount: bridges.stats.revetmentSegmentCount,
      },
      // 记录本次生成用的是哪套实现，供 UI 的「真实项目做法」说明区展示
      providers: {
        terrain: terrainProvider.id,
        waterway: waterwayProvider.id,
        waterLevel: waterLevelProvider.id,
        modifiers: terrainModifiers.map((m) => m.id),
        notes: {
          terrain: terrainProvider.realWorldNote,
          waterway: waterwayProvider.realWorldNote,
          waterLevel: waterLevelProvider.realWorldNote,
          landUse: LAND_USE_REAL_WORLD_NOTE,
          vegetation: VEGETATION_REAL_WORLD_NOTE,
          bridge: BRIDGE_REAL_WORLD_NOTE,
          modifiers: terrainModifiers.map((m) => m.realWorldNote),
        },
      },
    };
  }

  return {
    config,
    generateTile,
    providers: { terrainProvider, waterwayProvider, waterLevelProvider, terrainModifiers },
  };
}
