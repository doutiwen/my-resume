<template>
  <div v-if="visible" class="plan-mask" @click.self="emit('close')">
    <div class="plan-modal">
      <div class="head">
        <div class="titles">
          <b>方案卡预览</b>
          <span>1440 × 900 版式 · 2× 导出 PNG</span>
        </div>
        <button type="button" class="close" @click="emit('close')">×</button>
      </div>

      <div class="preview">
        <canvas ref="canvasEl"></canvas>
        <p v-if="!rendered" class="empty">当前没有可导出的低空网络</p>
      </div>

      <div class="actions">
        <span>深色科技风 · 由规划数据平面重绘，不是三维截图</span>
        <button type="button" class="primary" :disabled="!rendered || downloading" @click="download">
          {{ downloading ? '导出中…' : '下载 PNG' }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
  import { ref, watch, nextTick } from 'vue';
  import { renderPlanCard, downloadPlanCard } from '../common/planCard.js';

  const props = defineProps({
    visible: { type: Boolean, default: false },
    network: { type: Object, default: null },
    city: { type: Object, default: null },
    seed: { type: Number, default: null },
  });

  const emit = defineEmits(['close']);

  const canvasEl = ref(null);
  const rendered = ref(false);
  const downloading = ref(false);

  // 弹窗每次打开都重绘：网络可能已经重新规划，缓存旧图会导出错方案
  watch(
    () => props.visible,
    async (visible) => {
      if (!visible) return;
      await nextTick();
      draw();
    },
    { immediate: true }
  );

  function draw() {
    if (!canvasEl.value || !props.network || !props.city) {
      rendered.value = false;
      return;
    }
    rendered.value = Boolean(
      renderPlanCard(canvasEl.value, {
        network: props.network,
        city: props.city,
        seed: props.seed,
      })
    );
  }

  async function download() {
    if (!canvasEl.value || !rendered.value) return;
    downloading.value = true;
    try {
      await downloadPlanCard(canvasEl.value, `low-altitude-plan-${props.seed ?? 'seed'}.png`);
    } finally {
      downloading.value = false;
    }
  }
</script>

<style lang="scss" scoped>
  .plan-mask {
    position: fixed;
    inset: 0;
    z-index: 70;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
    background: rgba(4, 8, 12, 0.68);
    backdrop-filter: blur(4px);
  }

  .plan-modal {
    display: flex;
    flex-direction: column;
    width: min(1080px, 100%);
    max-height: 94vh;
    padding: 14px 16px 12px;
    border: 1px solid rgba(73, 215, 255, 0.22);
    border-radius: 14px;
    background: rgba(10, 18, 26, 0.98);
    box-shadow: 0 24px 60px rgba(0, 0, 0, 0.55);
    color: #e6edf3;
    user-select: none;
  }

  .head {
    display: flex;
    align-items: flex-start;
    margin-bottom: 10px;

    .titles {
      display: flex;
      flex-direction: column;

      b {
        color: #fff;
        font-size: 14px;
        letter-spacing: 0.4px;
      }

      span {
        margin-top: 2px;
        color: #6f8798;
        font-size: 10px;
      }
    }

    .close {
      margin-left: auto;
      border: none;
      background: transparent;
      color: #9fb0bf;
      font-size: 18px;
      line-height: 1;
      cursor: pointer;

      &:hover {
        color: #fff;
      }
    }
  }

  .preview {
    display: flex;
    flex: 1;
    align-items: center;
    justify-content: center;
    min-height: 0;
    overflow: hidden;
    border: 1px solid rgba(255, 255, 255, 0.07);
    border-radius: 10px;
    background: #05090f;

    canvas {
      display: block;
      width: auto;
      height: auto;
      max-width: 100%;
      max-height: 64vh;
    }

    .empty {
      margin: 0;
      padding: 60px 0;
      color: #7f95a5;
      font-size: 12px;
    }
  }

  .actions {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-top: 10px;

    span {
      color: #5f7484;
      font-size: 10px;
    }

    .primary {
      margin-left: auto;
      padding: 6px 16px;
      border: 1px solid rgba(73, 215, 255, 0.5);
      border-radius: 999px;
      background: rgba(73, 215, 255, 0.14);
      color: #bdeeff;
      font-size: 11px;
      cursor: pointer;

      &:hover:not(:disabled) {
        background: rgba(73, 215, 255, 0.24);
      }

      &:disabled {
        opacity: 0.45;
        cursor: not-allowed;
      }
    }
  }

  @media (max-width: 900px) {
    .preview canvas {
      max-height: 56vh;
    }
  }
</style>
