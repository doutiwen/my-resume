<template>
  <BoardPanel title="机房空间索引" sub="Space Index" :padded="false">
    <template #extra>
      <ul class="si-legend">
        <li v-for="l in legend" :key="l.key">
          <i :class="`is-${l.key}`"></i>{{ l.label }}
        </li>
      </ul>
      <span class="si-tag">2D 平面示意 · WebGL 不可用</span>
    </template>

    <div class="si">
      <div class="si-plan">
        <div class="si-line">
          <span class="si-line__label">A 排</span>
          <div class="si-racks">
            <button
              v-for="r in rowA"
              :key="r.id"
              class="si-rack"
              :class="[`is-${r.status}`, { 'is-selected': r.id === selectedRackId }]"
              @click="store.selectRack(r.id)"
            >
              <span class="si-rack__head">
                <b>{{ r.id }}</b>
                <i>{{ r.name }}</i>
              </span>
              <span class="si-rack__temp">
                {{ r.temp == null ? '—' : r.temp }}<em v-if="r.temp != null">℃</em>
              </span>
              <span class="si-rack__load">
                <i :style="{ width: r.load + '%' }"></i>
              </span>
              <span class="si-rack__foot">
                <span>{{ r.kind }}</span>
                <span>{{ r.load }}%</span>
              </span>
            </button>
          </div>
        </div>

        <div class="si-aisle">
          <span class="si-aisle__line"></span>
          <span class="si-aisle__text">冷通道 1200mm</span>
          <span class="si-aisle__line"></span>
        </div>

        <div class="si-line">
          <span class="si-line__label">B 排</span>
          <div class="si-racks">
            <button
              v-for="r in rowB"
              :key="r.id"
              class="si-rack"
              :class="[`is-${r.status}`, { 'is-selected': r.id === selectedRackId }]"
              @click="store.selectRack(r.id)"
            >
              <span class="si-rack__head">
                <b>{{ r.id }}</b>
                <i>{{ r.name }}</i>
              </span>
              <span class="si-rack__temp">
                {{ r.temp == null ? '—' : r.temp }}<em v-if="r.temp != null">℃</em>
              </span>
              <span class="si-rack__load">
                <i :style="{ width: r.load + '%' }"></i>
              </span>
              <span class="si-rack__foot">
                <span>{{ r.kind }}</span>
                <span>{{ r.load }}%</span>
              </span>
            </button>
          </div>
        </div>
      </div>

      <div class="si-foot">
        <span>机柜 600 × 1200 × 2000 mm</span>
        <span class="si-foot__sel">
          选中 {{ selectedRack.id }} · {{ selectedRack.name }} · {{ selectedRack.kind }}
        </span>
      </div>
    </div>
  </BoardPanel>
</template>

<script setup>
  import { computed } from 'vue';
  import BoardPanel from './BoardPanel.vue';
  import { useIdcStore } from '../store/idcBoard';

  const store = useIdcStore();

  const rowA = computed(() => store.racks.filter((r) => r.row === 'A'));
  const rowB = computed(() => store.racks.filter((r) => r.row === 'B'));
  const selectedRackId = computed(() => store.selectedRackId);
  const selectedRack = computed(() => store.selectedRack);

  const legend = [
    { key: 'normal', label: '正常' },
    { key: 'warning', label: '预警' },
    { key: 'critical', label: '严重' },
    { key: 'offline', label: '离线' },
  ];
</script>

<style scoped lang="scss">
  .si-legend {
    display: flex;
    gap: 10px;
    list-style: none;

    li {
      display: flex;
      align-items: center;
      gap: 4px;
      font-size: 10px;
      color: var(--ds-text-3);
    }

    i {
      width: 8px;
      height: 8px;
      border-radius: 2px;
      border: 1px solid var(--ds-line-3);

      &.is-normal {
        background: var(--ds-surface-3);
      }
      &.is-warning {
        background: var(--ds-warn-soft);
        border-color: var(--ds-warn);
      }
      &.is-critical {
        background: var(--ds-danger-soft);
        border-color: var(--ds-danger);
      }
      &.is-offline {
        background: transparent;
        border-style: dashed;
      }
    }
  }

  .si-tag {
    font-size: 10px;
    color: var(--ds-text-4);
    padding-left: 10px;
    border-left: 1px solid var(--ds-line-2);
  }

  .si {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 18px;
    padding: 20px 24px;
  }

  // 只做俯视平面示意：不旋转、不漫游，避免抢走 3D 区的位置
  .si-plan {
    display: flex;
    flex-direction: column;
    align-items: center;
  }

  .si-line {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .si-line__label {
    width: 30px;
    font-size: 11px;
    color: var(--ds-text-3);
    text-align: right;
  }

  .si-racks {
    display: flex;
    gap: 14px;
  }

  .si-rack {
    position: relative;
    width: 108px;
    height: 200px;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 7px;
    padding: 9px 10px;
    background: var(--ds-surface-2);
    border: 1px solid var(--ds-line-2);
    border-radius: var(--ds-r-md);
    font-family: inherit;
    text-align: left;
    cursor: pointer;

    &:hover {
      border-color: var(--ds-line-3);
    }

    &.is-warning {
      background: var(--ds-warn-soft);
      border-color: color-mix(in srgb, var(--ds-warn) 55%, transparent);
    }

    &.is-critical {
      background: var(--ds-danger-soft);
      border-color: color-mix(in srgb, var(--ds-danger) 60%, transparent);
    }

    &.is-offline {
      background: transparent;
      border-style: dashed;

      .si-rack__temp,
      .si-rack__foot {
        color: var(--ds-text-4);
      }
    }

    &.is-selected {
      box-shadow: inset 0 0 0 1px var(--ds-brand);
      border-color: var(--ds-brand);
    }
  }

  .si-rack__head {
    display: flex;
    align-items: baseline;
    gap: 5px;

    b {
      font-size: 13px;
      font-weight: 600;
      color: var(--ds-text-1);
      font-variant-numeric: tabular-nums;
    }

    i {
      font-style: normal;
      font-size: 10px;
      color: var(--ds-text-4);
    }
  }

  .si-rack__temp {
    font-size: 22px;
    font-weight: 600;
    line-height: 1.1;
    color: var(--ds-text-1);
    font-variant-numeric: tabular-nums;

    em {
      font-style: normal;
      font-size: 11px;
      margin-left: 1px;
      color: var(--ds-text-3);
    }
  }

  .is-critical .si-rack__temp {
    color: var(--ds-danger);
  }
  .is-warning .si-rack__temp {
    color: var(--ds-warn);
  }

  .si-rack__load {
    height: 4px;
    border-radius: 2px;
    background: var(--ds-track);
    overflow: hidden;

    i {
      display: block;
      height: 100%;
      background: var(--ds-text-3);
      border-radius: 2px;
    }
  }

  .is-warning .si-rack__load i {
    background: var(--ds-warn);
  }
  .is-critical .si-rack__load i {
    background: var(--ds-danger);
  }

  .si-rack__foot {
    display: flex;
    justify-content: space-between;
    font-size: 10px;
    color: var(--ds-text-3);
    font-variant-numeric: tabular-nums;
  }

  .si-aisle {
    display: flex;
    align-items: center;
    gap: 12px;
    height: 66px;
    padding-left: 42px;
  }

  .si-aisle__line {
    flex: 1;
    height: 1px;
    background: repeating-linear-gradient(
      90deg,
      var(--ds-line-2) 0 6px,
      transparent 6px 12px
    );
  }

  .si-aisle__text {
    flex: none;
    font-size: 10px;
    letter-spacing: 0.08em;
    color: var(--ds-text-4);
  }

  .si-foot {
    display: flex;
    justify-content: space-between;
    padding-top: 12px;
    border-top: 1px solid var(--ds-line-1);
    font-size: 10px;
    color: var(--ds-text-4);
  }

  .si-foot__sel {
    color: var(--ds-text-3);
    font-variant-numeric: tabular-nums;
  }
</style>
