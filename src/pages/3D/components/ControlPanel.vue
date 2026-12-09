<template>
  <div class="panel">
    <div class="panel-title">程序化城市</div>

    <label class="row">
      <span>种子</span>
      <input
        :value="seed"
        type="number"
        min="1"
        :disabled="generating"
        @input="emit('update:seed', Number($event.target.value))"
      />
    </label>

    <!-- 时段：6 点日出、18 点日落，改时间会同步太阳方位与水面高光 -->
    <label class="row range">
      <span>时段</span>
      <input
        :value="hour"
        type="range"
        min="6"
        max="18"
        step="0.1"
        @input="emit('update:hour', Number($event.target.value))"
      />
      <b class="hour">{{ hourLabel }}</b>
    </label>

    <label class="toggle">
      <input
        :checked="waterAnimated"
        type="checkbox"
        @change="emit('update:waterAnimated', $event.target.checked)"
      />
      <span>水面流动</span>
    </label>

    <label class="toggle">
      <input
        :checked="reflectionEnabled"
        type="checkbox"
        @change="emit('update:reflectionEnabled', $event.target.checked)"
      />
      <span>水面反射</span>
    </label>

    <div class="actions">
      <button type="button" :disabled="generating" @click="emit('regenerate')">
        重新生成
      </button>
      <button
        type="button"
        class="ghost"
        :disabled="generating"
        @click="emit('random-seed')"
      >
        换种子
      </button>
    </div>

    <div class="section-title">图层</div>
    <div class="layers">
      <label v-for="layer in layers" :key="layer.key" class="layer">
        <input
          type="checkbox"
          :checked="layer.visible"
          @change="emit('toggle-layer', layer.key)"
        />
        <span>{{ layer.label }}</span>
      </label>
    </div>

    <div class="section-title">机位</div>
    <div class="presets">
      <button
        v-for="preset in presets"
        :key="preset.key"
        type="button"
        class="ghost"
        @click="emit('preset', preset.key)"
      >
        {{ preset.label }}
      </button>
    </div>
  </div>
</template>

<script setup>
  defineProps({
    seed: { type: Number, required: true },
    hour: { type: Number, required: true },
    hourLabel: { type: String, required: true },
    waterAnimated: { type: Boolean, default: true },
    reflectionEnabled: { type: Boolean, default: true },
    generating: { type: Boolean, default: false },
    // [{ key, label, visible }]
    layers: { type: Array, default: () => [] },
    // [{ key, label }]
    presets: { type: Array, default: () => [] },
  });

  const emit = defineEmits([
    'update:seed',
    'update:hour',
    'update:waterAnimated',
    'update:reflectionEnabled',
    'regenerate',
    'random-seed',
    'toggle-layer',
    'preset',
  ]);
</script>

<style lang="scss" scoped>
  .panel {
    position: absolute;
    top: 16px;
    left: 16px;
    width: 232px;
    padding: 14px 16px;
    border-radius: 10px;
    background: rgba(14, 22, 30, 0.82);
    backdrop-filter: blur(8px);
    color: #e6edf3;
    font-size: 12px;
    line-height: 1.6;
    user-select: none;
  }

  .panel-title {
    margin-bottom: 10px;
    font-size: 13px;
    font-weight: 600;
    letter-spacing: 0.4px;
    color: #fff;
  }

  .row {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 10px;

    span {
      flex: 0 0 32px;
      color: #9fb0bf;
    }

    input {
      flex: 1;
      min-width: 0;
      padding: 4px 8px;
      border: 1px solid rgba(255, 255, 255, 0.18);
      border-radius: 6px;
      background: rgba(255, 255, 255, 0.06);
      color: #e6edf3;
      font-size: 12px;
      outline: none;

      &:focus {
        border-color: #4a9eda;
      }
    }
  }

  .range {
    input[type='range'] {
      flex: 1;
      min-width: 0;
      height: 4px;
      padding: 0;
      border: none;
      border-radius: 2px;
      background: rgba(255, 255, 255, 0.18);
      accent-color: #4a9eda;
      cursor: pointer;
    }

    .hour {
      flex: 0 0 38px;
      color: #fff;
      font-size: 12px;
      font-weight: 500;
      text-align: right;
      font-variant-numeric: tabular-nums;
    }
  }

  .toggle {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-bottom: 10px;
    color: #9fb0bf;
    cursor: pointer;

    input {
      margin: 0;
      accent-color: #4a9eda;
      cursor: pointer;
    }
  }

  .actions {
    display: flex;
    gap: 8px;
    margin-bottom: 12px;

    button {
      flex: 1;
      padding: 6px 0;
      border: none;
      border-radius: 6px;
      background: #2f81c7;
      color: #fff;
      font-size: 12px;
      cursor: pointer;
      transition: background-color 0.2s;

      &:hover:not(:disabled) {
        background: #3f95dd;
      }

      &:disabled {
        opacity: 0.5;
        cursor: not-allowed;
      }

      &.ghost {
        background: rgba(255, 255, 255, 0.12);

        &:hover:not(:disabled) {
          background: rgba(255, 255, 255, 0.2);
        }
      }
    }
  }

  .section-title {
    margin: 10px 0 6px;
    padding-top: 8px;
    border-top: 1px solid rgba(255, 255, 255, 0.12);
    color: #7fb6e0;
    font-size: 11px;
  }

  .layers {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 2px 10px;
  }

  .layer {
    display: flex;
    align-items: center;
    gap: 5px;
    color: #9fb0bf;
    cursor: pointer;

    input {
      margin: 0;
      accent-color: #4a9eda;
      cursor: pointer;
    }
  }

  .presets {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;

    button {
      padding: 5px 0;
      border: none;
      border-radius: 6px;
      background: rgba(255, 255, 255, 0.12);
      color: #e6edf3;
      font-size: 11px;
      cursor: pointer;
      transition: background-color 0.2s;

      &:hover {
        background: rgba(255, 255, 255, 0.2);
      }
    }
  }

  // 窄屏：面板收窄，避免占满画布
  @media (max-width: 900px) {
    .panel {
      width: 188px;
      padding: 10px 12px;
      font-size: 11px;
    }

    .row span {
      flex-basis: 28px;
    }
  }
</style>
