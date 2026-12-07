<template>
  <!-- WebGL 不可用时退回 2D 平面示意，不给出空白面板 -->
  <SpaceIndex v-if="!webglOk" />

  <BoardPanel v-else title="机房空间索引" sub="Space Index" :padded="false">
    <template #extra>
      <ul class="si3d-legend">
        <li v-for="item in legend" :key="item.key">
          <i :class="`is-${item.key}`"></i>{{ item.label }}
        </li>
      </ul>
      <span class="si3d-tag">{{ replayTag }}</span>
    </template>

    <div class="si3d">
      <div ref="stage" class="si3d__stage">
        <!-- 排 / 冷通道注记：由场景投影世界坐标得到，文字用 HTML 保证清晰 -->
        <div class="si3d__anchors">
          <span
            v-for="anchor in anchors"
            :key="anchor.text"
            :style="{ left: `${anchor.x}px`, top: `${anchor.y}px` }"
          >
            {{ anchor.text }}
          </span>
        </div>

        <!-- 悬停标签：编号 + 名称 + 该时刻温度，其余读数仍在 2D 面板 -->
        <div v-if="hover" class="si3d__tip" :style="{ left: `${hover.x}px`, top: `${hover.y}px` }">
          <b>{{ hover.id }}</b>
          <span>{{ hover.name }} · {{ hover.kind }}</span>
          <em :class="`is-${hover.status}`">{{ hover.temp == null ? '离线' : `${hover.temp}℃` }}</em>
        </div>
      </div>

      <div class="si3d__foot">
        <span>机柜 600 × 1200 × 2000 mm · 冷通道 1200 mm</span>
        <span class="si3d__sel">
          选中 {{ selectedRack.id }} · {{ selectedRack.name }} · {{ selectedRack.kind }}
        </span>
      </div>
    </div>
  </BoardPanel>
</template>

<script setup>
  import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
  import BoardPanel from './BoardPanel.vue';
  import SpaceIndex from './SpaceIndex.vue';
  import { RackScene } from './scene/rackScene';
  import { useIdcStore } from '../store/idcBoard';
  import { useTheme } from '../theme/useTheme';

  const store = useIdcStore();
  const { theme } = useTheme();

  const stage = ref(null);
  const webglOk = ref(true);
  const hover = ref(null);
  const anchors = ref([]);

  let scene = null;

  const selectedRack = computed(() => store.selectedRack);

  const legend = [
    { key: 'normal', label: '正常' },
    { key: 'warning', label: '预警' },
    { key: 'critical', label: '严重' },
    { key: 'offline', label: '离线' },
  ];

  // 回放时刻决定机柜颜色，阈值与 2D 面板保持同一套判断（离线优先）
  const rackViews = computed(() => {
    const hour = store.selectedHour;
    return store.racks.map((rack) => {
      const temp = rack.tempSeries[hour];
      let status = 'normal';
      if (temp == null) status = 'offline';
      else if (temp >= 30) status = 'critical';
      else if (temp >= 27) status = 'warning';
      return { id: rack.id, name: rack.name, kind: rack.kind, temp, status };
    });
  });

  const replayTag = computed(() => (store.isLive ? '实时数据' : `${store.hourLabel} 回放`));

  // 3D 只认 CSS 变量，不维护第二份色板；切换主题时把新值交给场景插值
  const readPalette = () => {
    const styles = getComputedStyle(document.documentElement);
    const pick = (name) => styles.getPropertyValue(name).trim();
    return {
      bg: pick('--ds-bg'),
      surface2: pick('--ds-surface-2'),
      surface3: pick('--ds-surface-3'),
      text1: pick('--ds-text-1'),
      text2: pick('--ds-text-2'),
      text4: pick('--ds-text-4'),
      brand: pick('--ds-brand'),
      warn: pick('--ds-warn'),
      danger: pick('--ds-danger'),
    };
  };

  onMounted(() => {
    try {
      scene = new RackScene(stage.value, {
        onHover: (view, x, y) => {
          hover.value = view ? { ...view, x, y } : null;
        },
        onSelect: (id) => store.selectRack(id),
        onAnchors: (list) => {
          anchors.value = list;
        },
      });
    } catch (error) {
      // 创建上下文失败（禁用 WebGL / 显卡黑名单）时整体退回 2D 方案
      webglOk.value = false;
      return;
    }
    scene.setPalette(readPalette());
    scene.setRacks(rackViews.value);
    scene.setSelected(store.selectedRackId);
  });

  onBeforeUnmount(() => {
    if (scene) scene.dispose();
    scene = null;
  });

  watch(rackViews, (views) => {
    if (!scene) return;
    scene.setRacks(views);
    // 悬停时切换回放时刻，标签跟着换数值，但位置保持不动
    if (hover.value) {
      const next = views.find((item) => item.id === hover.value.id);
      if (next) hover.value = { ...next, x: hover.value.x, y: hover.value.y };
    }
  });

  watch(
    () => store.selectedRackId,
    (id) => {
      if (scene) scene.setSelected(id);
    },
  );

  watch(theme, async () => {
    await nextTick();
    if (scene) scene.setPalette(readPalette());
  });
</script>

<style scoped lang="scss">
  .si3d-legend {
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

  .si3d-tag {
    font-size: 10px;
    color: var(--ds-text-4);
    padding-left: 10px;
    border-left: 1px solid var(--ds-line-2);
    font-variant-numeric: tabular-nums;
  }

  .si3d {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }

  // 画布铺满舞台，注记与标签叠在上面；整块保持不可选中，避免拖拽时选到文字
  .si3d__stage {
    position: relative;
    flex: 1;
    min-height: 0;
    overflow: hidden;
    background: var(--ds-surface-1);
    user-select: none;

    :deep(canvas) {
      display: block;
      width: 100%;
      height: 100%;
    }
  }

  .si3d__anchors {
    position: absolute;
    inset: 0;
    pointer-events: none;

    span {
      position: absolute;
      transform: translate(-50%, -50%);
      white-space: nowrap;
      font-size: 10px;
      letter-spacing: 0.08em;
      color: var(--ds-text-4);
    }
  }

  .si3d__tip {
    position: absolute;
    transform: translate(-50%, -100%) translateY(-10px);
    display: flex;
    align-items: baseline;
    gap: 7px;
    padding: 5px 9px;
    background: var(--ds-surface-2);
    border: 1px solid var(--ds-line-2);
    border-radius: var(--ds-r-sm);
    box-shadow: var(--ds-shadow);
    white-space: nowrap;
    pointer-events: none;
    font-variant-numeric: tabular-nums;

    b {
      font-size: 12px;
      font-weight: 600;
      color: var(--ds-text-1);
    }

    span {
      font-size: 10px;
      color: var(--ds-text-3);
    }

    em {
      font-style: normal;
      font-size: 12px;
      font-weight: 600;
      color: var(--ds-text-2);

      &.is-warning {
        color: var(--ds-warn);
      }

      &.is-critical {
        color: var(--ds-danger);
      }

      &.is-offline {
        color: var(--ds-text-4);
      }
    }
  }

  .si3d__foot {
    flex: none;
    display: flex;
    justify-content: space-between;
    padding: 10px 12px;
    border-top: 1px solid var(--ds-line-1);
    font-size: 10px;
    color: var(--ds-text-4);
  }

  .si3d__sel {
    color: var(--ds-text-3);
    font-variant-numeric: tabular-nums;
  }
</style>
