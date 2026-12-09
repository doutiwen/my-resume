<template>
  <div class="stats">
    <div class="stats-title">
      <span>运行统计</span>
      <b>{{ backend.toUpperCase() }}</b>
    </div>

    <div class="rows">
      <div><span>生成耗时</span><b>{{ stats.elapsedMs.toFixed(0) }} ms</b></div>
      <div><span>地形顶点</span><b>{{ num(stats.vertexCount) }}</b></div>
      <div><span>路网节点</span><b>{{ num(stats.nodeCount) }}</b></div>
      <div><span>道路段</span><b>{{ num(stats.roadCount) }}</b></div>
      <div><span>跨河桥</span><b>{{ num(stats.bridgeCount) }}</b></div>
      <div><span>交叉口</span><b>{{ num(stats.junctionCount) }}</b></div>
      <div><span>街区</span><b>{{ num(stats.blockCount) }}</b></div>
      <div><span>地块</span><b>{{ num(stats.lotCount) }}</b></div>
      <div><span>建筑</span><b>{{ num(stats.buildingCount) }}</b></div>
      <div><span>建筑批次</span><b>{{ stats.buildingBatchCount }}</b></div>
      <div><span>地标</span><b>{{ stats.landmarkCount }}</b></div>
      <div><span>屋顶设备</span><b>{{ num(stats.rooftopPropCount) }}</b></div>
      <div><span>行道树</span><b>{{ num(stats.streetTreeCount) }}</b></div>
      <div><span>公园树</span><b>{{ num(stats.parkTreeCount) }}</b></div>
      <div><span>路灯</span><b>{{ num(stats.streetLightCount) }}</b></div>
      <div><span>桥墩</span><b>{{ num(stats.pierCount) }}</b></div>
      <div><span>栏杆柱</span><b>{{ num(stats.railingPostCount) }}</b></div>
      <div><span>最高楼</span><b>{{ stats.buildingMaxHeight.toFixed(0) }} m</b></div>
      <div><span>三角形</span><b>{{ num(stats.triangles) }}</b></div>
      <div><span>DrawCall</span><b>{{ stats.drawCalls }}</b></div>
    </div>

    <!-- 用地构成：图例与地块面色同源，按面积占比显示 -->
    <div class="landuse">
      <div v-for="item in landUseRows" :key="item.code" class="landuse-item">
        <i :style="{ backgroundColor: item.color }"></i>
        <span>{{ item.name }}</span>
        <b>{{ item.ratio }}%</b>
      </div>
    </div>

    <details class="notes">
      <summary>真实项目做法</summary>
      <p><i>地形</i>{{ notes.terrain }}</p>
      <p><i>水系</i>{{ notes.waterway }}</p>
      <p><i>水位</i>{{ notes.waterLevel }}</p>
      <p><i>用地</i>{{ notes.landUse }}</p>
      <p><i>植被</i>{{ notes.vegetation }}</p>
      <p><i>桥梁</i>{{ notes.bridge }}</p>
    </details>
  </div>
</template>

<script setup>
  defineProps({
    stats: { type: Object, required: true },
    landUseRows: { type: Array, default: () => [] },
    notes: { type: Object, default: () => ({}) },
    backend: { type: String, default: 'webgpu' },
  });

  const num = (value) => (value ?? 0).toLocaleString('en-US');
</script>

<style lang="scss" scoped>
  .stats {
    position: absolute;
    top: 64px;
    right: 16px;
    width: 240px;
    max-height: calc(100% - 96px);
    overflow-y: auto;
    padding: 12px 14px;
    border-radius: 10px;
    background: rgba(14, 22, 30, 0.82);
    backdrop-filter: blur(8px);
    color: #e6edf3;
    font-size: 12px;
    line-height: 1.55;
    user-select: none;

    // 滚动条收细，避免遮住数值
    &::-webkit-scrollbar {
      width: 4px;
    }

    &::-webkit-scrollbar-thumb {
      border-radius: 2px;
      background: rgba(255, 255, 255, 0.18);
    }
  }

  .stats-title {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    margin-bottom: 8px;
    font-size: 12px;
    font-weight: 600;
    color: #fff;

    b {
      font-size: 10px;
      font-weight: 500;
      color: #7fb6e0;
      letter-spacing: 0.4px;
    }
  }

  .rows {
    div {
      display: flex;
      justify-content: space-between;
      color: #9fb0bf;

      b {
        color: #fff;
        font-weight: 500;
      }
    }
  }

  .landuse {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 3px 10px;
    margin-top: 8px;
    padding-top: 8px;
    border-top: 1px solid rgba(255, 255, 255, 0.12);
    color: #9fb0bf;
    font-size: 11px;
  }

  .landuse-item {
    display: flex;
    align-items: center;
    gap: 5px;

    i {
      flex: 0 0 8px;
      width: 8px;
      height: 8px;
      border-radius: 2px;
    }

    b {
      margin-left: auto;
      color: #fff;
      font-weight: 500;
    }
  }

  .notes {
    margin-top: 8px;
    padding-top: 8px;
    border-top: 1px solid rgba(255, 255, 255, 0.12);
    color: #9fb0bf;

    summary {
      cursor: pointer;
      color: #7fb6e0;
      outline: none;
    }

    p {
      margin: 8px 0 0;
      font-size: 11px;
      line-height: 1.65;

      i {
        display: inline-block;
        margin-right: 6px;
        padding: 0 5px;
        border-radius: 3px;
        background: rgba(255, 255, 255, 0.1);
        color: #cfdae4;
        font-style: normal;
      }
    }
  }

  // 窄屏优先保证画布与操作面板，统计面板直接收起
  @media (max-width: 900px) {
    .stats {
      display: none;
    }
  }
</style>
