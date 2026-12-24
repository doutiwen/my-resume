<template>
  <div
    ref="canvasRef"
    class="canvas"
    data-tour="canvas"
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
    @scroll="onCanvasScroll"
    @contextmenu="openContextMenu"
  >
    <div class="canvas__inner" :style="{ zoom, maxWidth: `${STAGE_WIDTH}px` }">
      <!-- 用 key 强制在编辑/预览切换时重建，保证注入的 mode 生效 -->
      <LcRenderer :key="mode" :store="store" :context="context" :mode="mode" />

      <!-- 空画布引导：覆盖在空白页上，按钮之外不拦截拖拽与落点 -->
      <div v-if="isEmpty" class="canvas__empty">
        <div class="canvas__empty-card">
          <span class="canvas__empty-eyebrow">画布是空的</span>
          <h3 class="canvas__empty-title">从模板开始，或拖入第一个组件</h3>
          <p class="canvas__empty-desc">模板已经配好布局与交互，套用后直接改文案即可。</p>
          <div class="canvas__empty-actions">
            <button
              type="button"
              class="canvas__empty-btn is-primary"
              @mousedown.stop
              @click.stop="emit('empty-action', 'templates')"
            >
              浏览模板
            </button>
            <button
              type="button"
              class="canvas__empty-btn"
              @mousedown.stop
              @click.stop="emit('empty-action', 'sample')"
            >
              恢复示例页
            </button>
          </div>
          <p class="canvas__empty-hint">也可以把左侧「组件」拖到画布中</p>
        </div>
      </div>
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

    <!-- 框选区域 -->
    <div v-if="marquee" class="canvas__marquee" :style="boxStyle(marquee)" />

    <!-- 拖拽自由定位节点时的对齐辅助线 -->
    <div v-if="guide.x != null" class="canvas__guide canvas__guide--v" :style="{ left: `${guide.x}px` }" />
    <div v-if="guide.y != null" class="canvas__guide canvas__guide--h" :style="{ top: `${guide.y}px` }" />

    <div class="canvas__zoom">
      <button type="button" @click="setZoom(zoom - 0.1)">−</button>
      <span>{{ Math.round(zoom * 100) }}%</span>
      <button type="button" @click="setZoom(zoom + 0.1)">＋</button>
      <button type="button" @click="setZoom(1)">重置</button>
    </div>

    <!-- 右键菜单：固定在鼠标位置，避免被画布滚动裁剪 -->
    <div
      v-if="menu"
      class="canvas__menu"
      :style="{ left: `${menu.x}px`, top: `${menu.y}px` }"
      @mousedown.stop
      @contextmenu.prevent
    >
      <button type="button" :disabled="!menuEditable" @click="runMenu('copy')">
        复制<em>Ctrl+C</em>
      </button>
      <button type="button" :disabled="!menuEditable" @click="runMenu('cut')">
        剪切<em>Ctrl+X</em>
      </button>
      <button type="button" :disabled="!clipboard?.hasContent()" @click="runMenu('paste')">
        粘贴<em>Ctrl+V</em>
      </button>
      <button type="button" :disabled="!menuEditable" @click="runMenu('delete')">
        删除<em>Delete</em>
      </button>
      <button type="button" :disabled="!menuNode || menuIsRoot" @click="runMenu('toggleLock')">
        {{ menuLocked ? '解锁' : '锁定' }}
      </button>
      <button type="button" :disabled="!menuEditable" @click="runMenu('hide')">隐藏</button>
      <button type="button" :disabled="!menuCanMoveUp" @click="runMenu('moveUp')">上移</button>
      <button type="button" :disabled="!menuCanMoveDown" @click="runMenu('moveDown')">下移</button>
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
  clipboard: { type: Object, default: null },
  mode: { type: String, default: 'edit' },
});

const canvasRef = ref(null);
const hoverRect = ref(null);
const selectionRects = ref([]);
const dropRect = ref(null);
const dropLine = ref(null);
const guide = ref({ x: null, y: null });
const marquee = ref(null); // 框选矩形（画布坐标系）
const zoom = ref(1);

// 画布宽度固定在桌面档：本项目只面向桌面编辑，不做移动/平板适配，因此不再提供设备切换
const STAGE_WIDTH = 880;

// 空画布引导：切模板 / 恢复示例由编辑器决定，画布只上报意图
const emit = defineEmits(['empty-action']);

// 根节点没有任何子节点时展示引导；预览态不打断真实页面
const isEmpty = computed(() => {
  void props.store.meta.version;
  if (props.mode !== 'edit') return false;
  return !Object.values(props.store.root.slots || {}).some((list) => list && list.length);
});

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
  stopMarquee();
  window.removeEventListener('mousedown', closeMenu);
  window.removeEventListener('keydown', onMenuKeydown);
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
  if (props.mode === 'preview' || hoverFrame || freeDrag || marqueeDrag) return;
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
  // 空白处按下开始框选，缩放条上的点击不参与
  if (!hitId) {
    if (!event.target?.closest?.('.canvas__zoom')) startMarquee(event);
    return;
  }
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

// ---------- 空白区框选 ----------
let marqueeDrag = null;

// 鼠标位置换算到画布坐标系，与选中框测量口径保持一致
function toCanvasPoint(event) {
  const canvas = canvasRef.value;
  const rect = canvas.getBoundingClientRect();
  return {
    x: event.clientX - rect.left + canvas.scrollLeft,
    y: event.clientY - rect.top + canvas.scrollTop,
  };
}

// 两个矩形是否相交
function intersects(a, b) {
  if (!a || !b) return false;
  return (
    a.left < b.left + b.width &&
    a.left + a.width > b.left &&
    a.top < b.top + b.height &&
    a.top + a.height > b.top
  );
}

// 收集框选命中的节点：父级命中后不再深入，避免父子同时入选
function pickInBox(box) {
  const picked = [];
  const visit = (node) => {
    if (!node || node.meta?.hidden) return;
    const rect = localRectOf(node.id);
    if (rect && intersects(rect, box)) {
      // 锁定节点不可选中，但不再往下找子节点
      if (!node.meta?.locked) picked.push(node.id);
      return;
    }
    for (const children of Object.values(node.slots || {})) {
      for (const child of children || []) visit(child);
    }
  };
  for (const children of Object.values(props.store.root.slots || {})) {
    for (const child of children || []) visit(child);
  }
  return picked;
}

// 应用框选结果：按住 Ctrl/⌘ 时为追加选择
function applyMarqueeSelection(ids) {
  const additive = marqueeDrag?.additive === true;
  const next = additive ? [...new Set([...marqueeDrag.base, ...ids])] : ids;
  if (!next.length) {
    props.selection.clear();
    return;
  }
  props.selection.select(next[0]);
  for (const id of next.slice(1)) props.selection.select(id, true);
}

function startMarquee(event) {
  if (!canvasRef.value) return;
  event.preventDefault();
  const point = toCanvasPoint(event);
  marqueeDrag = {
    startX: point.x,
    startY: point.y,
    additive: event.ctrlKey || event.metaKey,
    base: props.selection.state.selectedIds.slice(),
    moved: false,
  };
  window.addEventListener('mousemove', onMarqueeMove);
  window.addEventListener('mouseup', onMarqueeEnd, { once: true });
}

function onMarqueeMove(event) {
  if (!marqueeDrag || !canvasRef.value) return;
  const point = toCanvasPoint(event);
  const box = {
    left: Math.min(marqueeDrag.startX, point.x),
    top: Math.min(marqueeDrag.startY, point.y),
    width: Math.abs(point.x - marqueeDrag.startX),
    height: Math.abs(point.y - marqueeDrag.startY),
  };
  // 超过 3px 才算框选，避免误伤普通点击
  if (box.width > 3 || box.height > 3) marqueeDrag.moved = true;
  if (!marqueeDrag.moved) return;
  marquee.value = box;
  hoverRect.value = null;
  applyMarqueeSelection(pickInBox(box));
}

function onMarqueeEnd() {
  const moved = marqueeDrag?.moved;
  marquee.value = null;
  marqueeDrag = null;
  window.removeEventListener('mousemove', onMarqueeMove);
  if (!moved) return;
  // 框选结束后忽略紧随的一次点击，否则会立刻清空选择
  suppressClick = true;
  setTimeout(() => {
    suppressClick = false;
  }, 300);
}

function stopMarquee() {
  marquee.value = null;
  marqueeDrag = null;
  window.removeEventListener('mousemove', onMarqueeMove);
}

// ---------- 右键菜单 ----------
const menu = ref(null); // { x, y, nodeId }，x/y 为视口坐标

const menuNode = computed(() => (menu.value?.nodeId ? props.store.getNode(menu.value.nodeId) : null));
const menuParent = computed(() => (menu.value?.nodeId ? props.store.find(menu.value.nodeId) : null));
const menuIsRoot = computed(() => !!menu.value && menu.value.nodeId === props.store.root.id);
const menuLocked = computed(() => menuNode.value?.meta?.locked === true);
// 根节点与锁定节点不做结构类操作
const menuEditable = computed(() => !!menuNode.value && !menuIsRoot.value && !menuLocked.value);
const menuCanMoveUp = computed(() => menuEditable.value && (menuParent.value?.index ?? 0) > 0);
const menuCanMoveDown = computed(() => {
  if (!menuEditable.value || !menuParent.value) return false;
  const parent = props.store.getNode(menuParent.value.parentId);
  const list = parent?.slots?.[menuParent.value.slotName] || [];
  return menuParent.value.index < list.length - 1;
});

// 滚动时关闭菜单，避免菜单与内容错位
function onCanvasScroll() {
  menu.value = null;
  refreshSelection();
}

function openContextMenu(event) {
  if (props.mode === 'preview') return;
  event.preventDefault();
  const id = getNodeIdFromEvent(event, canvasRef.value);
  const targetId = id || '';
  // 右键可编辑节点时同步选中，保证菜单操作与选中一致
  if (targetId && targetId !== props.store.root.id && !props.store.getNode(targetId)?.meta?.locked) {
    if (!props.selection.isSelected(targetId)) props.selection.select(targetId);
  }
  menu.value = { x: event.clientX, y: event.clientY, nodeId: targetId };
}

function closeMenu() {
  menu.value = null;
}

function onMenuKeydown(event) {
  if (event.key === 'Escape') closeMenu();
}

function runMenu(action) {
  const id = menu.value?.nodeId;
  const node = id ? props.store.getNode(id) : null;
  const parent = id ? props.store.find(id) : null;

  if (action === 'copy') props.clipboard?.copy();
  else if (action === 'cut') props.clipboard?.cut();
  else if (action === 'paste') props.clipboard?.paste();
  else if (action === 'delete') {
    const ids = props.selection.state.selectedIds.filter((item) => item !== props.store.root.id);
    // 右键的是多选中的一员时整组删除
    if (ids.length > 1 && props.selection.isSelected(id)) props.commands.removeNodes(ids);
    else props.commands.removeNode(id);
    props.selection.clear();
  } else if (action === 'toggleLock') {
    props.commands.updateMeta(id, { locked: !node?.meta?.locked });
  } else if (action === 'hide') {
    props.commands.updateMeta(id, { hidden: true });
    props.selection.clear();
  } else if (action === 'moveUp' && parent?.parentId) {
    props.commands.moveNode(id, parent.parentId, parent.slotName, parent.index - 1);
  } else if (action === 'moveDown' && parent?.parentId) {
    props.commands.moveNode(id, parent.parentId, parent.slotName, parent.index + 1);
  }
  closeMenu();
}

// 菜单打开时监听全局点击与 Esc，点击外部即关闭
watch(menu, (next) => {
  if (next) {
    window.addEventListener('mousedown', closeMenu);
    window.addEventListener('keydown', onMenuKeydown);
  } else {
    window.removeEventListener('mousedown', closeMenu);
    window.removeEventListener('keydown', onMenuKeydown);
  }
});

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
  // 多页容器会标记当前页面插槽，落点优先使用它
  const slotEl = event.target?.closest?.('[data-lc-slot]');
  const preferredSlot = slotEl?.getAttribute('data-lc-slot') || '';
  let id = getNodeIdFromEvent(event, canvasRef.value);
  while (id) {
    const node = props.store.getNode(id);
    if (!node) return null;
    const manifest = props.registry.get(node.type);
    if (manifest?.container) {
      const slotName =
        preferredSlot && manifest.container.slots.some((slot) => slot.name === preferredSlot)
          ? preferredSlot
          : manifest.container.slots[0]?.name;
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
  position: relative;
  margin: 0 auto;
  transform-origin: top center;
}

/* 空画布引导：卡片本身不拦截事件，只有按钮可点 */
.canvas__empty {
  position: absolute;
  inset: 0;
  z-index: 5;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  box-sizing: border-box;
  pointer-events: none;
}
.canvas__empty-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  max-width: 420px;
  padding: 24px;
  border: 1px dashed #c9d6e6;
  border-radius: 12px;
  background: #fff;
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.06);
  text-align: center;
  pointer-events: none;
}
.canvas__empty-eyebrow {
  font-size: 12px;
  color: #8c959f;
}
.canvas__empty-title {
  margin: 0;
  font-size: 17px;
  font-weight: 600;
  color: #1f2328;
}
.canvas__empty-desc {
  margin: 0;
  font-size: 13px;
  line-height: 1.7;
  color: #57606a;
}
.canvas__empty-actions {
  display: flex;
  gap: 8px;
  margin-top: 4px;
}
.canvas__empty-btn {
  padding: 7px 14px;
  border: 1px solid #d0d7de;
  border-radius: 6px;
  background: #fff;
  color: #1f2328;
  font-size: 13px;
  cursor: pointer;
  pointer-events: auto;
  transition: opacity 0.15s ease;
}
.canvas__empty-btn.is-primary {
  border-color: #1677ff;
  background: #1677ff;
  color: #fff;
}
.canvas__empty-btn:hover {
  opacity: 0.86;
}
.canvas__empty-hint {
  margin: 0;
  font-size: 11px;
  color: #a3acb6;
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

/* 框选矩形 */
.canvas__marquee {
  position: absolute;
  border: 1px dashed #1677ff;
  background: rgba(22, 119, 255, 0.08);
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

/* 右键菜单 */
.canvas__menu {
  position: fixed;
  z-index: 30;
  min-width: 168px;
  padding: 4px;
  border: 1px solid #e4e8ee;
  border-radius: 8px;
  background: #fff;
  box-shadow: 0 8px 24px rgba(15, 23, 42, 0.16);
}
.canvas__menu button {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  width: 100%;
  padding: 6px 10px;
  border: none;
  border-radius: 5px;
  background: transparent;
  font-size: 13px;
  color: #1f2328;
  text-align: left;
  cursor: pointer;
}
.canvas__menu button:hover:not(:disabled) {
  background: #f2f6ff;
  color: #1677ff;
}
.canvas__menu button:disabled {
  color: #c0c7d0;
  cursor: not-allowed;
}
.canvas__menu em {
  font-style: normal;
  font-size: 11px;
  color: #8c959f;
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
/* 循环节点在编辑态只渲染一份，用标签说明真实份数 */
.canvas :deep(.lc-node-tip--repeat) {
  align-self: flex-start;
  padding: 1px 6px;
  border: 1px dashed #b9c6d8;
  border-radius: 4px;
  font-size: 11px;
  color: #57606a;
  background: #fafbfc;
  font-family: ui-monospace, Consolas, monospace;
}
</style>
