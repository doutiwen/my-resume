<template>
  <div
    ref="canvasRef"
    class="canvas"
    :class="{ 'canvas--preview': mode === 'preview' }"
    @dragover.prevent="onDragOver"
    @dragleave="onDragLeave"
    @drop.prevent="onDrop"
    @dragstart="onNodeDragStart"
    @dragend="onNodeDragEnd"
    @mousedown="onMouseDown"
    @click="onClick"
    @mousemove="onMouseMove"
    @mouseleave="onMouseLeave"
    @wheel.ctrl.prevent="onWheel"
    @scroll="refreshSelection"
  >
    <div class="canvas__inner" :style="{ zoom }">
      <!-- 用 key 强制在编辑/预览切换时重建，保证注入的 mode 生效 -->
      <LcRenderer :key="mode" :store="store" :context="context" :mode="mode" />
    </div>

    <!-- 选中/悬停框与插入线都是画布层，不参与节点布局 -->
    <div v-if="hoverRect" class="canvas__box canvas__box--hover" :style="boxStyle(hoverRect)" />
    <div
      v-for="item in selectionRects"
      :key="item.id"
      class="canvas__box canvas__box--selected"
      :style="boxStyle(item.rect)"
    >
      <span v-if="item.primary" class="canvas__chip">{{ selectedLabel }}</span>
    </div>
    <div v-if="dropRect" class="canvas__box canvas__box--drop" :style="boxStyle(dropRect)" />
    <div v-if="dropLine" class="canvas__line" :style="lineStyle(dropLine)" />

    <!-- 拖拽自由定位节点时的对齐辅助线 -->
    <div v-if="guide.x != null" class="canvas__guide canvas__guide--v" :style="{ left: `${guide.x}px` }" />
    <div v-if="guide.y != null" class="canvas__guide canvas__guide--h" :style="{ top: `${guide.y}px` }" />

    <div class="canvas__zoom">
      <button type="button" @click="setZoom(zoom - 0.1)">−</button>
      <span>{{ Math.round(zoom * 100) }}%</span>
      <button type="button" @click="setZoom(zoom + 0.1)">＋</button>
      <button type="button" @click="setZoom(1)">重置</button>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import LcRenderer from '../core/Renderer';
import { DOC_VERSION, createId, normalizeNode } from '../core/index.js';
import { DND_MIME, adjustMoveIndex, computeDropIndex, getNodeIdFromEvent, measureNodeRect, rectToLocal } from './dnd';
import { dndState } from './dnd-state';

const props = defineProps({
  store: { type: Object, required: true },
  context: { type: Object, required: true },
  selection: { type: Object, required: true },
  commands: { type: Object, required: true },
  registry: { type: Object, required: true },
  mode: { type: String, default: 'edit' },
});

const canvasRef = ref(null);
const hoverRect = ref(null);
const selectionRects = ref([]);
const dropRect = ref(null);
const dropLine = ref(null);
const guide = ref({ x: null, y: null });
const zoom = ref(1);

// 吸附阈值（屏幕像素）
const SNAP_DISTANCE = 6;

const selectedLabel = computed(() => {
  const id = props.selection.state.selectedId;
  if (!id) return '';
  const node = props.store.getNode(id);
  if (!node) return '';
  const extra =
    props.selection.state.selectedIds.length > 1
      ? ` 等 ${props.selection.state.selectedIds.length} 个`
      : '';
  return `${props.registry.get(node.type)?.title || node.type}${extra} · ${id}`;
});

function boxStyle(rect) {
  return {
    left: `${rect.left}px`,
    top: `${rect.top}px`,
    width: `${rect.width}px`,
    height: `${rect.height}px`,
  };
}

function lineStyle(line) {
  return {
    left: `${line.left}px`,
    top: `${line.top}px`,
    width: `${line.width}px`,
  };
}

// 取节点可视元素（包裹层是 display:contents，本身没有盒子）
function nodeElement(id) {
  const wrapper = canvasRef.value?.querySelector(`[data-lc-id="${id}"]`);
  return wrapper ? wrapper.firstElementChild || wrapper : null;
}

// 取节点在画布坐标系中的位置
function localRectOf(id) {
  const el = canvasRef.value?.querySelector(`[data-lc-id="${id}"]`);
  const rect = measureNodeRect(el);
  return rect ? rectToLocal(rect, canvasRef.value) : null;
}

// 多选时逐个测量，主选中项带标签
function refreshSelection() {
  if (props.mode === 'preview') {
    selectionRects.value = [];
    return;
  }
  selectionRects.value = props.selection.state.selectedIds
    .map((id) => {
      const rect = localRectOf(id);
      return rect ? { id, rect, primary: id === props.selection.state.selectedId } : null;
    })
    .filter(Boolean);
}

watch(
  () => props.selection.state.selectedIds.slice(),
  () => nextTick(refreshSelection),
);

// 文档变化后位置可能改变，需要重新测量
watch(
  () => props.store.meta.version,
  () => nextTick(refreshSelection),
);

watch(
  () => props.mode,
  () => nextTick(refreshSelection),
);

let resizeHandler = null;
onMounted(() => {
  resizeHandler = () => refreshSelection();
  window.addEventListener('resize', resizeHandler);
});
onBeforeUnmount(() => {
  if (resizeHandler) window.removeEventListener('resize', resizeHandler);
  stopFreeDrag(true);
});

// ---------- 画布缩放 ----------
function setZoom(next) {
  const value = Math.min(1.6, Math.max(0.5, Number(next.toFixed(2))));
  zoom.value = value;
  nextTick(refreshSelection);
}

function onWheel() {
  setZoom(zoom.value + 0.05);
}

// ---------- 选择与悬停 ----------
let suppressClick = false;

function onClick(event) {
  if (suppressClick) return;
  if (props.mode === 'preview') return;
  const id = getNodeIdFromEvent(event, canvasRef.value);
  const additive = event.ctrlKey || event.metaKey;
  if (!id) {
    if (!additive) props.selection.clear();
    return;
  }
  // 锁定节点不参与选中，避免误改
  if (props.store.getNode(id)?.meta?.locked) return;
  props.selection.select(id, additive);
}

let hoverFrame = 0;
function onMouseMove(event) {
  if (props.mode === 'preview' || hoverFrame || freeDrag) return;
  hoverFrame = requestAnimationFrame(() => {
    hoverFrame = 0;
    const id = getNodeIdFromEvent(event, canvasRef.value);
    props.selection.hover(id);
    hoverRect.value = id && !props.store.getNode(id)?.meta?.locked ? localRectOf(id) : null;
  });
}

function onMouseLeave() {
  props.selection.hover('');
  hoverRect.value = null;
}

// ---------- 自由定位节点拖拽 ----------
let freeDrag = null;

// 向上找最近的可拖动自由定位节点
function findFreeNodeId(id) {
  let cursor = id;
  while (cursor) {
    const node = props.store.getNode(cursor);
    if (!node) return '';
    if (node.style?.positionMode === 'free' && !node.meta?.locked) return cursor;
    cursor = props.store.find(cursor)?.parentId;
  }
  return '';
}

function onMouseDown(event) {
  if (props.mode === 'preview' || event.button !== 0) return;
  const hitId = getNodeIdFromEvent(event, canvasRef.value);
  if (!hitId) return;
  const id = findFreeNodeId(hitId);
  if (!id) return;

  const node = props.store.getNode(id);
  const el = nodeElement(id);
  if (!node || !el) return;

  event.preventDefault();
  props.selection.select(id);
  freeDrag = {
    id,
    el,
    originX: Number(node.style?.x) || 0,
    originY: Number(node.style?.y) || 0,
    clientX: event.clientX,
    clientY: event.clientY,
    moved: false,
    nextX: 0,
    nextY: 0,
  };
  window.addEventListener('mousemove', onFreeDragMove);
  window.addEventListener('mouseup', onFreeDragEnd, { once: true });
}

// 计算吸附：对齐父容器与兄弟节点的边缘/中心
function computeSnap(el) {
  const rect = el.getBoundingClientRect();
  const parentId = props.store.find(freeDrag.id)?.parentId;
  const parentEl = parentId ? nodeElement(parentId) : null;
  const parentRect = parentEl?.getBoundingClientRect();

  const xs = [];
  const ys = [];
  if (parentRect) {
    xs.push(parentRect.left, parentRect.left + parentRect.width / 2, parentRect.right);
    ys.push(parentRect.top, parentRect.top + parentRect.height / 2, parentRect.bottom);
  }

  const parentNode = parentId ? props.store.getNode(parentId) : null;
  if (parentNode?.slots) {
    for (const children of Object.values(parentNode.slots)) {
      for (const child of children || []) {
        if (child.id === freeDrag.id) continue;
        const childRect = nodeElement(child.id)?.getBoundingClientRect();
        if (!childRect) continue;
        xs.push(childRect.left, childRect.left + childRect.width / 2, childRect.right);
        ys.push(childRect.top, childRect.top + childRect.height / 2, childRect.bottom);
      }
    }
  }

  const nodeXs = [rect.left, rect.left + rect.width / 2, rect.right];
  const nodeYs = [rect.top, rect.top + rect.height / 2, rect.bottom];

  let bestX = 0;
  let bestAbsX = Infinity;
  let guideX = null;
  let bestY = 0;
  let bestAbsY = Infinity;
  let guideY = null;

  for (const target of xs) {
    for (const current of nodeXs) {
      const diff = target - current;
      const abs = Math.abs(diff);
      if (abs <= SNAP_DISTANCE && abs < bestAbsX) {
        bestAbsX = abs;
        bestX = diff;
        guideX = target;
      }
    }
  }
  for (const target of ys) {
    for (const current of nodeYs) {
      const diff = target - current;
      const abs = Math.abs(diff);
      if (abs <= SNAP_DISTANCE && abs < bestAbsY) {
        bestAbsY = abs;
        bestY = diff;
        guideY = target;
      }
    }
  }

  return { dx: bestX, dy: bestY, guideX, guideY };
}

function onFreeDragMove(event) {
  if (!freeDrag) return;
  const scale = zoom.value || 1;
  const rawX = freeDrag.originX + (event.clientX - freeDrag.clientX) / scale;
  const rawY = freeDrag.originY + (event.clientY - freeDrag.clientY) / scale;
  if (Math.abs(event.clientX - freeDrag.clientX) > 3 || Math.abs(event.clientY - freeDrag.clientY) > 3) {
    freeDrag.moved = true;
  }

  // 先按原始位置预览，再计算吸附并修正
  freeDrag.el.style.position = 'absolute';
  freeDrag.el.style.left = `${rawX}px`;
  freeDrag.el.style.top = `${rawY}px`;

  const snap = computeSnap(freeDrag.el);
  freeDrag.nextX = Math.round(rawX + snap.dx / scale);
  freeDrag.nextY = Math.round(rawY + snap.dy / scale);
  freeDrag.el.style.left = `${freeDrag.nextX}px`;
  freeDrag.el.style.top = `${freeDrag.nextY}px`;

  const canvasRect = canvasRef.value.getBoundingClientRect();
  guide.value = {
    x: snap.guideX == null ? null : snap.guideX - canvasRect.left + canvasRef.value.scrollLeft,
    y: snap.guideY == null ? null : snap.guideY - canvasRect.top + canvasRef.value.scrollTop,
  };
  hoverRect.value = null;
}

function onFreeDragEnd() {
  stopFreeDrag(false);
}

// 结束拖拽：一次性提交为一条可撤销命令
function stopFreeDrag(silent) {
  window.removeEventListener('mousemove', onFreeDragMove);
  if (!freeDrag) {
    guide.value = { x: null, y: null };
    return;
  }
  const { id, el, moved, nextX, nextY } = freeDrag;
  freeDrag = null;
  guide.value = { x: null, y: null };
  el.style.left = '';
  el.style.top = '';
  el.style.position = '';

  if (moved && !silent) {
    suppressClick = true;
    // 拖拽结束后短时间内忽略一次点击，避免误触发选中
    setTimeout(() => {
      suppressClick = false;
    }, 300);
    props.commands.updateStyle(id, { positionMode: 'free', x: nextX, y: nextY });
  }
}

// ---------- 拖入/移动节点 ----------
function isDescendant(ancestorId, id) {
  let cursor = props.store.find(id)?.parentId;
  while (cursor) {
    if (cursor === ancestorId) return true;
    cursor = props.store.find(cursor)?.parentId;
  }
  return false;
}

function onNodeDragStart(event) {
  if (props.mode === 'preview') return;
  const id = getNodeIdFromEvent(event, canvasRef.value);
  if (!id || id === props.store.root.id || props.store.getNode(id)?.meta?.locked) {
    event.preventDefault();
    return;
  }
  dndState.type = '';
  dndState.sourceId = id;
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('text/plain', id);
}

function onNodeDragEnd() {
  dndState.sourceId = '';
  dropRect.value = null;
  dropLine.value = null;
}

function resolveDropTarget(event) {
  let id = getNodeIdFromEvent(event, canvasRef.value);
  while (id) {
    const node = props.store.getNode(id);
    if (!node) return null;
    const manifest = props.registry.get(node.type);
    if (manifest?.container) {
      const slotName = manifest.container.slots[0]?.name;
      if (!slotName) return null;
      const childIds = (node.slots?.[slotName] || []).map((child) => child.id);
      return {
        containerId: id,
        slotName,
        index: computeDropIndex(canvasRef.value, childIds, event.clientY),
      };
    }
    id = props.store.find(id)?.parentId;
  }
  return null;
}

function computeDropLine(target) {
  const node = props.store.getNode(target.containerId);
  if (!node) return null;
  const childIds = (node.slots?.[target.slotName] || []).map((child) => child.id);

  if (!childIds.length) {
    const local = localRectOf(target.containerId);
    if (!local) return null;
    return { left: local.left + 10, top: local.top + 10, width: Math.max(local.width - 20, 40) };
  }

  const atEnd = target.index >= childIds.length;
  const refId = atEnd ? childIds[childIds.length - 1] : childIds[target.index];
  const local = localRectOf(refId);
  if (!local) return null;
  return {
    left: local.left,
    top: atEnd ? local.top + local.height : local.top,
    width: local.width,
  };
}

function onDragOver(event) {
  if (props.mode === 'preview') return;
  if (!dndState.type && !dndState.sourceId) return;
  event.dataTransfer.dropEffect = dndState.sourceId ? 'move' : 'copy';
  const target = resolveDropTarget(event);
  if (!target) {
    dropRect.value = null;
    dropLine.value = null;
    return;
  }
  dropRect.value = localRectOf(target.containerId);
  dropLine.value = computeDropLine(target);
}

function onDragLeave() {
  dropRect.value = null;
  dropLine.value = null;
}

function onDrop(event) {
  const sourceId = dndState.sourceId;
  const type = dndState.type || event.dataTransfer.getData(DND_MIME);
  dndState.sourceId = '';
  dndState.type = '';
  dropRect.value = null;
  dropLine.value = null;

  const target = resolveDropTarget(event);
  if (!target) return;

  // 画布内移动
  if (sourceId) {
    if (target.containerId === sourceId || isDescendant(sourceId, target.containerId)) return;
    const source = props.store.find(sourceId);
    const sameSlot =
      !!source &&
      source.parentId === target.containerId &&
      source.slotName === target.slotName;
    const index = adjustMoveIndex({
      sameSlot,
      sourceIndex: source?.index ?? -1,
      targetIndex: target.index,
    });
    props.commands.moveNode(sourceId, target.containerId, target.slotName, index);
    props.selection.select(sourceId);
    return;
  }

  // 从组件库新增
  const manifest = props.registry.get(type);
  if (!manifest) return;
  const node = normalizeNode(
    {
      id: createId(),
      type,
      version: DOC_VERSION,
      props: {},
      style: {},
      events: [],
    },
    manifest,
  );
  props.commands.addNode(target.containerId, target.slotName, node, target.index);
  props.selection.select(node.id);
}
</script>

<style scoped>
.canvas {
  position: relative;
  flex: 1;
  min-width: 0;
  padding: 24px;
  overflow: auto;
  background: #eef1f5;
}
.canvas__inner {
  max-width: 880px;
  margin: 0 auto;
  transform-origin: top center;
}
.canvas__box {
  position: absolute;
  pointer-events: none;
  box-sizing: border-box;
}
.canvas__box--hover {
  border: 1px dashed #8cb8ff;
}
.canvas__box--selected {
  border: 1px solid #1677ff;
}
.canvas__box--drop {
  border: 1px dashed #1677ff;
  background: rgba(22, 119, 255, 0.04);
}
.canvas__chip {
  position: absolute;
  top: -20px;
  left: -1px;
  padding: 2px 6px;
  border-radius: 4px 4px 0 0;
  background: #1677ff;
  color: #fff;
  font-size: 11px;
  white-space: nowrap;
}
.canvas__line {
  position: absolute;
  height: 2px;
  background: #1677ff;
  pointer-events: none;
}

/* 对齐辅助线 */
.canvas__guide {
  position: absolute;
  pointer-events: none;
  background: #ff7a45;
}
.canvas__guide--v {
  top: 0;
  bottom: 0;
  width: 1px;
}
.canvas__guide--h {
  left: 0;
  right: 0;
  height: 1px;
}

/* 缩放控制条 */
.canvas__zoom {
  position: sticky;
  bottom: 0;
  display: flex;
  align-items: center;
  gap: 6px;
  width: max-content;
  margin-top: 12px;
  margin-left: auto;
  padding: 4px 8px;
  border: 1px solid #dfe5ec;
  border-radius: 999px;
  background: #fff;
  box-shadow: 0 2px 8px rgba(15, 23, 42, 0.08);
}
.canvas__zoom button {
  border: none;
  background: transparent;
  cursor: pointer;
  font-size: 12px;
  color: #57606a;
}
.canvas__zoom span {
  min-width: 40px;
  text-align: center;
  font-size: 12px;
  color: #1f2328;
}

/* 节点加载/错误/隐藏占位：内核包裹层是 display:contents，需要内部元素自己撑开 */
.canvas :deep(.lc-node-tip) {
  padding: 8px 12px;
  border-radius: 6px;
  font-size: 13px;
}
.canvas :deep(.lc-node-tip--loading) {
  background: #f2f4f7;
  color: #57606a;
}
.canvas :deep(.lc-node-tip--error) {
  background: #fff1f0;
  border: 1px solid #ffccc7;
  color: #cf1322;
}
.canvas :deep(.lc-node-tip--hidden) {
  border: 1px dashed #d0d7de;
  color: #8c959f;
  background: #fafbfc;
}
</style>
