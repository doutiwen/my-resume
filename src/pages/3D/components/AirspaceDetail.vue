<template>
  <div v-if="selection" class="airspace-detail">
    <button type="button" class="close" @click="emit('close')">×</button>

    <div class="head">
      <div>
        <b>{{ title }}</b>
        <span>{{ item?.id }}</span>
      </div>
      <button type="button" class="locate" @click="emit('locate')">定位</button>
    </div>

    <template v-if="route">
      <div class="status" :class="route.status">{{ statusText(route.status) }}</div>
      <div class="rows">
        <div><span>起降点</span><b>{{ route.stationId || '—' }}</b></div>
        <div>
          <span>需求点</span>
          <b>
            {{ route.demandId }}
            <i v-if="demandOfRoute"> · {{ landUseName(demandOfRoute.landUse) }}</i>
          </b>
        </div>
        <div><span>航路长度</span><b>{{ Math.round(route.length) }} m</b></div>
        <div><span>预计时效</span><b>{{ duration(route.durationSeconds) }}</b></div>
        <div><span>航路点数</span><b>{{ route.path?.length ?? 0 }}</b></div>
      </div>

      <div v-if="relatedIssues.length" class="issues">
        <div class="sub">审批问题</div>
        <p
          v-for="(issue, index) in relatedIssues"
          :key="index"
          :class="issue.level"
        >
          {{ issue.message }}
        </p>
      </div>
    </template>

    <template v-else-if="station">
      <div class="status approved">
        {{ station.type === 'roof' ? '屋顶起降点' : '地面起降点' }}
      </div>
      <div class="rows">
        <div><span>坪面高度</span><b>{{ station.padY.toFixed(1) }} m</b></div>
        <div><span>服务半径</span><b>{{ station.serviceRadius }} m</b></div>
        <div><span>覆盖权重</span><b>{{ percent(station.coverageWeight) }}</b></div>
        <div><span>分配航路</span><b>{{ stationRouteCount }} 条</b></div>
        <div><span>服务需求点</span><b>{{ stationDemandCount }} 个</b></div>
      </div>
    </template>

    <template v-else-if="demand">
      <div class="rows">
        <div><span>用地性质</span><b>{{ landUseName(demand.landUse) }}</b></div>
        <div><span>地块面积</span><b>{{ Math.round(demand.area) }} ㎡</b></div>
        <div><span>需求权重</span><b>{{ (demand.weight * 100).toFixed(1) }}%</b></div>
        <div><span>航路状态</span><b>{{ routeOfDemand ? statusText(routeOfDemand.status) : '未生成' }}</b></div>
        <div><span>预计时效</span><b>{{ routeOfDemand ? duration(routeOfDemand.durationSeconds) : '—' }}</b></div>
        <div><span>所属起降点</span><b>{{ stationOfDemand?.id || '—' }}</b></div>
      </div>
    </template>

    <template v-else-if="zone">
      <div class="status rejected">禁飞区</div>
      <div class="rows">
        <div><span>半径</span><b>{{ zone.radius }} m</b></div>
        <div><span>地面高度</span><b>{{ (zone.groundY ?? 0).toFixed(1) }} m</b></div>
        <div><span>说明</span><b>{{ zone.reason }}</b></div>
      </div>
    </template>
  </div>
</template>

<script setup>
  import { computed } from 'vue';
  import { LAND_USE_META } from '../common/generator/landUse.js';

  const props = defineProps({
    selection: { type: Object, default: null },
    network: { type: Object, default: null },
  });

  const emit = defineEmits(['close', 'locate']);

  const type = computed(() => props.selection?.type || '');
  const item = computed(() => props.selection?.item || null);

  const route = computed(() => (type.value === 'route' ? item.value : null));
  const station = computed(() => (type.value === 'station' ? item.value : null));
  const demand = computed(() => (type.value === 'demand' ? item.value : null));
  const zone = computed(() => (type.value === 'noFly' ? item.value : null));

  const demandOfRoute = computed(() => {
    if (!route.value) return null;
    return props.network?.demand.find((point) => point.id === route.value.demandId) || null;
  });

  const routeOfDemand = computed(() => {
    if (!demand.value) return null;
    return props.network?.routes.find((route) => route.demandId === demand.value.id) || null;
  });

  const stationOfDemand = computed(() => {
    if (!routeOfDemand.value) return null;
    return (
      props.network?.stations.find((station) => station.id === routeOfDemand.value.stationId) ||
      null
    );
  });

  const stationRouteCount = computed(() => {
    if (!station.value) return 0;
    return props.network?.routes.filter((route) => route.stationId === station.value.id).length || 0;
  });

  const stationDemandCount = computed(() => {
    if (!station.value) return 0;
    return (
      props.network?.demand.filter(
        (point) =>
          Math.hypot(point.x - station.value.x, point.z - station.value.z) <=
          station.value.serviceRadius
      ).length || 0
    );
  });

  const relatedIssues = computed(() => {
    if (!route.value) return [];
    return (props.network?.approval.issues || []).filter(
      (issue) =>
        issue.routeId === route.value.id || issue.routeIds?.includes(route.value.id)
    );
  });

  const title = computed(
    () =>
      ({
        route: '航路详情',
        station: '起降点详情',
        demand: '需求点详情',
        noFly: '禁飞区详情',
      })[type.value] || '详情'
  );

  function statusText(status) {
    return { approved: '审批通过', warning: '有条件通过', rejected: '审批驳回' }[status] || '—';
  }

  function landUseName(code) {
    return LAND_USE_META[code]?.name || code || '—';
  }

  function duration(seconds) {
    if (!Number.isFinite(seconds)) return '—';
    return `${(seconds / 60).toFixed(1)} min`;
  }

  function percent(value) {
    return `${Math.round((value || 0) * 100)}%`;
  }
</script>

<style lang="scss" scoped>
  .airspace-detail {
    position: absolute;
    left: 16px;
    bottom: 16px;
    width: 282px;
    max-height: 48vh;
    overflow-y: auto;
    padding: 12px 14px;
    border: 1px solid rgba(73, 215, 255, 0.22);
    border-radius: 10px;
    background: rgba(10, 18, 26, 0.92);
    backdrop-filter: blur(10px);
    color: #e6edf3;
    font-size: 12px;
    line-height: 1.55;
    user-select: none;

    &::-webkit-scrollbar {
      width: 4px;
    }

    &::-webkit-scrollbar-thumb {
      border-radius: 2px;
      background: rgba(255, 255, 255, 0.18);
    }
  }

  .close {
    position: absolute;
    top: 6px;
    right: 8px;
    border: none;
    background: transparent;
    color: #9fb0bf;
    font-size: 16px;
    line-height: 1;
    cursor: pointer;

    &:hover {
      color: #fff;
    }
  }

  .head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    margin-bottom: 9px;

    div {
      display: flex;
      flex-direction: column;

      b {
        color: #fff;
        font-size: 13px;
        font-weight: 600;
      }

      span {
        color: #6f8798;
        font-size: 10px;
      }
    }
  }

  .locate {
    margin-right: 18px;
    padding: 3px 9px;
    border: 1px solid rgba(73, 215, 255, 0.4);
    border-radius: 999px;
    background: rgba(73, 215, 255, 0.1);
    color: #bdeeff;
    font-size: 10px;
    cursor: pointer;

    &:hover {
      background: rgba(73, 215, 255, 0.2);
    }
  }

  .status {
    display: inline-block;
    margin-bottom: 8px;
    padding: 2px 8px;
    border-radius: 999px;
    font-size: 10px;

    &.approved {
      background: rgba(56, 196, 136, 0.16);
      color: #5ee2a0;
    }

    &.warning {
      background: rgba(255, 200, 87, 0.16);
      color: #ffc857;
    }

    &.rejected,
    &.pending {
      background: rgba(255, 93, 93, 0.16);
      color: #ff7b7b;
    }
  }

  .rows {
    div {
      display: flex;
      justify-content: space-between;
      gap: 10px;
      padding: 2px 0;
      color: #8fa4b3;

      b {
        max-width: 170px;
        color: #eaf6ff;
        font-weight: 500;
        text-align: right;

        i {
          color: #8fa4b3;
          font-style: normal;
          font-weight: 400;
        }
      }
    }
  }

  .issues {
    margin-top: 8px;
    padding-top: 8px;
    border-top: 1px solid rgba(255, 255, 255, 0.08);

    .sub {
      margin-bottom: 4px;
      color: #7f95a5;
      font-size: 10px;
    }

    p {
      margin: 3px 0 0;
      font-size: 11px;

      &.error {
        color: #ff8f8f;
      }

      &.warning {
        color: #ffd27a;
      }
    }
  }

  @media (max-width: 900px) {
    .airspace-detail {
      top: 72px;
      bottom: auto;
      left: 8px;
      width: calc(100% - 16px);
      max-height: 38vh;
    }
  }
</style>
