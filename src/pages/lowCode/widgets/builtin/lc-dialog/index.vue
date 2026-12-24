<template>
  <!-- 编辑态：铺平展示，方便直接往里拖组件；预览态才变成浮层 -->
  <section v-if="mode === 'edit'" class="lc-dialog-edit" :style="css">
    <header class="lc-dialog__head">
      <span class="lc-dialog__title">{{ title }}</span>
      <span class="lc-dialog__badge">弹层 · 预览时是浮层，用动作切换 visible</span>
    </header>
    <div class="lc-dialog__body"><slot /></div>
  </section>

  <!-- 预览/运行态：浮层；关闭走 close 事件，由动作 setProps visible=false 收尾 -->
  <Teleport v-else-if="visible" to="body">
    <div class="lc-dialog">
      <div class="lc-dialog__mask" @click.self="onMaskClick"></div>
      <section class="lc-dialog__panel" :style="panelCss" role="dialog" :aria-label="title">
        <header class="lc-dialog__head">
          <span class="lc-dialog__title">{{ title }}</span>
          <button
            v-if="showClose"
            type="button"
            class="lc-dialog__close"
            aria-label="关闭"
            @click="close"
          >
            ×
          </button>
        </header>
        <div class="lc-dialog__body"><slot /></div>
      </section>
    </div>
  </Teleport>
</template>

<script setup>
import { computed } from 'vue';
import { styleToCss } from '../../../core/style';

const props = defineProps({
  node: { type: Object, required: true },
  mode: { type: String, default: 'preview' },
  onEvent: { type: Function, default: () => {} },
});

const visible = computed(() => props.node.props?.visible === true);
const title = computed(() => props.node.props?.title || '弹层');
const showClose = computed(() => props.node.props?.showClose !== false);
const width = computed(() => {
  const value = Number(props.node.props?.width);
  return Number.isFinite(value) && value > 0 ? value : 480;
});

const css = computed(() => styleToCss(props.node.style));
// 面板才是真正的"卡片"，样式与宽度都落在它身上
const panelCss = computed(() => ({ ...css.value, width: `${width.value}px` }));

function close() {
  props.onEvent('close');
}

// 点遮罩关闭：点内容不会冒泡成 self，不会误关
function onMaskClick() {
  if (props.node.props?.maskClosable === false) return;
  close();
}
</script>

<style scoped>
.lc-dialog {
  position: fixed;
  inset: 0;
  z-index: 1200;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  box-sizing: border-box;
}
.lc-dialog__mask {
  position: absolute;
  inset: 0;
  background: rgba(15, 23, 42, 0.45);
}
.lc-dialog__panel {
  position: relative;
  z-index: 1;
  max-width: 100%;
  max-height: 82vh;
  overflow: auto;
  box-sizing: border-box;
  box-shadow: 0 18px 48px rgba(15, 23, 42, 0.24);
}
.lc-dialog__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}
.lc-dialog__title {
  font-size: 16px;
  font-weight: 600;
}
.lc-dialog__close {
  flex: none;
  width: 24px;
  height: 24px;
  padding: 0;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: #8c959f;
  font-size: 20px;
  line-height: 1;
  cursor: pointer;
}
.lc-dialog__close:hover {
  background: #f2f4f7;
  color: #1f2328;
}
.lc-dialog__body {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
/* 编辑态：虚线占位，不影响画布布局 */
.lc-dialog-edit {
  display: flex;
  flex-direction: column;
  gap: 10px;
  border: 1px dashed #c7d0dc;
  background: #fbfcfe;
}
.lc-dialog__badge {
  font-size: 11px;
  color: #8c959f;
}
</style>
