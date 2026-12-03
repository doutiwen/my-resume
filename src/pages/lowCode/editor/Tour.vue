<template>
  <Teleport to="body">
    <div v-if="visible" class="tour">
      <!-- 高亮块：用超大阴影把四周压暗 -->
      <div class="tour__spot" :style="spotStyle" />
      <div class="tour__card" :style="cardStyle">
        <div class="tour__step">第 {{ index + 1 }} / {{ steps.length }} 步</div>
        <h4 class="tour__title">{{ steps[index].title }}</h4>
        <p class="tour__desc">{{ steps[index].desc }}</p>
        <div class="tour__actions">
          <button type="button" class="tour__skip" @click="finish">跳过</button>
          <button type="button" class="tour__next" @click="next">
            {{ index === steps.length - 1 ? '开始使用' : '下一步' }}
          </button>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue';

const props = defineProps({
  visible: { type: Boolean, default: false },
});
const emit = defineEmits(['done']);

// 四个锚点：组件区、画布、撤销、导出
const steps = [
  {
    target: '[data-tour="palette"]',
    title: '组件区',
    desc: '点击组件卡片即可放入当前选中的容器，也可以直接拖到画布上。',
  },
  {
    target: '[data-tour="canvas"]',
    title: '画布',
    desc: '拖动可调整位置，右键可以复制、删除、锁定或隐藏节点。',
  },
  {
    target: '[data-tour="undo"]',
    title: '撤销与重做',
    desc: '所有改动都是可回退的命令，也可以在「历史」里直接跳回某一步。',
  },
  {
    target: '[data-tour="export"]',
    title: '导出',
    desc: '导出可运行 HTML 或 Vue 组件，零依赖、双击即可打开。',
  },
];

const index = ref(0);
const rect = ref(null);

// 测量当前锚点位置
function measure() {
  const el = document.querySelector(steps[index.value].target);
  rect.value = el ? el.getBoundingClientRect() : null;
}

function refresh() {
  nextTick(measure);
}

function onKeydown(event) {
  if (event.key === 'Escape') finish();
  if (event.key === 'Enter') next();
}

function start() {
  index.value = 0;
  refresh();
  window.addEventListener('resize', refresh);
  window.addEventListener('keydown', onKeydown);
}

function stop() {
  window.removeEventListener('resize', refresh);
  window.removeEventListener('keydown', onKeydown);
}

function next() {
  if (index.value >= steps.length - 1) finish();
  else index.value += 1;
}

function finish() {
  stop();
  rect.value = null;
  emit('done');
}

watch(
  () => props.visible,
  (visible) => {
    if (visible) start();
    else stop();
  },
);

watch(index, refresh);
onBeforeUnmount(stop);

const spotStyle = computed(() => {
  if (!rect.value) return { display: 'none' };
  return {
    left: `${rect.value.left - 4}px`,
    top: `${rect.value.top - 4}px`,
    width: `${rect.value.width + 8}px`,
    height: `${rect.value.height + 8}px`,
  };
});

// 卡片尽量贴在高亮块下方，并限制在视口内
const cardStyle = computed(() => {
  const width = 300;
  if (!rect.value) {
    return { left: '50%', top: '120px', transform: 'translateX(-50%)', width: `${width}px` };
  }
  const left = Math.min(Math.max(12, rect.value.left), window.innerWidth - width - 12);
  const top = Math.min(rect.value.bottom + 12, window.innerHeight - 190);
  return { left: `${left}px`, top: `${top}px`, width: `${width}px` };
});
</script>

<style scoped>
.tour {
  position: fixed;
  inset: 0;
  z-index: 3000;
}
.tour__spot {
  position: fixed;
  border-radius: 8px;
  box-shadow: 0 0 0 9999px rgba(15, 23, 42, 0.45);
  pointer-events: none;
  transition: all 0.18s ease;
}
.tour__card {
  position: fixed;
  padding: 16px 18px;
  border-radius: 10px;
  background: #fff;
  box-shadow: 0 12px 32px rgba(15, 23, 42, 0.24);
  font-family: 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif;
}
.tour__step {
  font-size: 12px;
  color: #1677ff;
}
.tour__title {
  margin: 6px 0 8px;
  font-size: 15px;
  color: #1f2328;
}
.tour__desc {
  margin: 0 0 14px;
  font-size: 13px;
  line-height: 1.7;
  color: #57606a;
}
.tour__actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
.tour__actions button {
  padding: 6px 14px;
  border-radius: 6px;
  border: 1px solid #dfe5ec;
  background: #fff;
  font-size: 13px;
  color: #57606a;
  cursor: pointer;
}
.tour__next {
  border-color: #1677ff;
  background: #1677ff;
  color: #fff;
}
.tour__next:hover {
  opacity: 0.9;
}
</style>
