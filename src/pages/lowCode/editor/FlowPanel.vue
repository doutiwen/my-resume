<template>
  <el-drawer
    :model-value="visible"
    title="数据流"
    size="720px"
    @update:model-value="emit('update:visible', $event)"
  >
    <div class="flow">
      <p class="flow__meta">{{ summary }}</p>

      <div class="flow__body">
        <aside class="flow__side">
          <div class="flow__tabs">
            <button type="button" :class="{ active: tab === 'nodes' }" @click="tab = 'nodes'">
              组件 {{ nodeList.length }}
            </button>
            <button type="button" :class="{ active: tab === 'refs' }" @click="tab = 'refs'">
              数据引用 {{ refList.length }}
            </button>
          </div>

          <ul class="flow__list">
            <li v-for="item in visibleList" :key="item.id">
              <button
                type="button"
                class="flow__row"
                :class="{ active: item.id === focusId }"
                @click="focus(item.id)"
              >
                <span class="flow__kind" :class="`flow__kind--${item.kind}`">
                  {{ kindLabel[item.kind] || item.kind }}
                </span>
                <span class="flow__name">{{ item.label }}</span>
              </button>
            </li>
          </ul>
          <p v-if="!visibleList.length" class="flow__empty">这里还没有内容。</p>
        </aside>

        <section class="flow__detail">
          <template v-if="detail">
            <h4 class="flow__title">{{ detail.title }}</h4>
            <p class="flow__sub">{{ detail.subtitle }}</p>

            <div v-for="group in detail.groups" :key="group.title" class="flow__group">
              <h5 class="flow__group-title">{{ group.title }}</h5>
              <ul v-if="group.items.length" class="flow__items">
                <li v-for="item in group.items" :key="item.id">
                  <button type="button" class="flow__item" @click="focus(item.id)">
                    <span class="flow__kind" :class="`flow__kind--${item.kind}`">
                      {{ kindLabel[item.kind] || item.kind }}
                    </span>
                    <span class="flow__item-label">{{ item.label }}</span>
                    <em v-if="item.hint" class="flow__hint">{{ item.hint }}</em>
                  </button>
                </li>
              </ul>
              <p v-else class="flow__group-empty">{{ group.empty }}</p>
            </div>

            <div v-if="detail.highlight.length" class="flow__actions">
              <el-button size="small" type="primary" plain @click="highlight">
                在画布中高亮 {{ detail.highlight.length }} 个节点
              </el-button>
            </div>
          </template>
          <p v-else class="flow__empty">选择一个组件或数据引用查看依赖关系。</p>
        </section>
      </div>
    </div>
  </el-drawer>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { ElMessage } from 'element-plus';
import { analyze, impact } from '../core/analyzer';

const props = defineProps({
  visible: { type: Boolean, default: false },
  store: { type: Object, required: true },
  selection: { type: Object, required: true },
  registry: { type: Object, required: true },
});
const emit = defineEmits(['update:visible']);

const tab = ref('nodes');
const focusId = ref('');

// 引用种类的展示名
const kindLabel = {
  node: '组件',
  state: '状态',
  source: '数据源',
  event: '事件参数',
  channel: '通道',
  bare: '未知变量',
};

// 文档不是响应式的，靠版本号触发重新分析
const analysis = computed(() => {
  void props.store.meta.version;
  return analyze(props.store.root, { registry: props.registry });
});

const entries = computed(() => new Map(analysis.value.nodes.map((item) => [item.id, item])));

// 打开面板时默认聚焦当前选中节点
watch(
  () => props.visible,
  (visible) => {
    if (!visible) return;
    const selected = props.selection.state.selectedId;
    focusId.value = selected && entries.value.has(selected) ? selected : props.store.root.id;
  },
);

function refLabel(id) {
  const [kind, ...rest] = id.split(':');
  const key = rest.join(':');
  if (kind === 'state') return `state.${key}`;
  if (kind === 'source') return `sources.${key}`;
  if (kind === 'channel') return `消息 ${key}`;
  if (kind === 'event') return `event.${key}`;
  if (kind === 'bare') return `未知变量 ${key}`;
  return id;
}

function labelOf(id) {
  const entry = entries.value.get(id);
  if (!entry) return id;
  return entry.kind === 'node' ? entry.type : refLabel(id);
}

// 左侧列表：文档节点与引用分开列，引用按"状态/数据源/通道"排序
const nodeList = computed(() =>
  analysis.value.nodes
    .filter((item) => item.kind === 'node')
    .map((item) => ({ id: item.id, kind: 'node', label: item.type })),
);

const refList = computed(() => {
  const order = { state: 0, source: 1, channel: 2, event: 3, bare: 4 };
  return Object.keys(analysis.value.byRef)
    .map((id) => ({ id, kind: entries.value.get(id)?.kind || 'ref', label: refLabel(id) }))
    .sort((a, b) => (order[a.kind] ?? 9) - (order[b.kind] ?? 9) || a.id.localeCompare(b.id));
});

const visibleList = computed(() => (tab.value === 'nodes' ? nodeList.value : refList.value));

const summary = computed(() => {
  const a = analysis.value;
  const nodes = a.nodes.filter((item) => item.kind === 'node').length;
  return `节点 ${nodes} 个 · 引用 ${refList.value.length} 条 · 依赖边 ${a.edges.length} 条（读 → 写、发 → 收）`;
});

// 把一组 id 转成可点击的条目
function toItems(ids, hintOf) {
  return ids.map((id) => ({
    id,
    kind: entries.value.get(id)?.kind || 'ref',
    label: labelOf(id),
    hint: hintOf ? hintOf(id) : '',
  }));
}

// 右侧详情：组件看上下游，引用看谁生产谁消费
const detail = computed(() => {
  const a = analysis.value;
  const id = focusId.value;
  const entry = entries.value.get(id);
  if (!entry) return null;

  if (entry.kind !== 'node') {
    const info = a.byRef[id] || { producers: [], consumers: [] };
    const producers = toItems(info.producers);
    const consumers = toItems(info.consumers);
    // 状态可以只有初始值，没有写入方
    if (entry.kind === 'state' && !producers.length) {
      producers.push({ id: '', kind: 'state', label: '页面初始状态', hint: 'doc.state' });
    }
    return {
      title: labelOf(id),
      subtitle: `生产方 ${info.producers.length} 个 · 消费方 ${info.consumers.length} 个`,
      groups: [
        { title: '谁生产', items: producers, empty: '没有任何节点写入这条引用' },
        { title: '谁消费', items: consumers, empty: '没有任何节点读取这条引用' },
      ],
      highlight: [],
    };
  }

  const upstream = (a.inn[id] || []).map((refId) => {
    const info = a.byRef[refId];
    const from = info && info.producers.length ? info.producers.map(labelOf).join('、') : '页面初始值';
    return { id: refId, kind: entries.value.get(refId)?.kind || 'ref', label: labelOf(refId), hint: `来自 ${from}` };
  });

  const downstream = (a.out[id] || []).map((refId) => {
    const info = a.byRef[refId];
    const to = info && info.consumers.length ? info.consumers.map(labelOf).join('、') : '暂无消费方';
    return { id: refId, kind: entries.value.get(refId)?.kind || 'ref', label: labelOf(refId), hint: `影响 ${to}` };
  });

  // 影响面会级联穿过状态与消息，只保留真实组件
  const affected = impact(a, id, 'down');

  return {
    title: entry.type,
    subtitle: `节点 ${id} · 上游 ${upstream.length} 条 · 下游 ${downstream.length} 条`,
    groups: [
      { title: '数据来自', items: upstream, empty: '这个节点不读取任何全局数据' },
      { title: '数据流向', items: downstream, empty: '这个节点不写状态、不发消息' },
      {
        title: `受影响组件 ${affected.length} 个`,
        items: toItems(affected),
        empty: '改动这里不会影响其他组件',
      },
    ],
    highlight: [id, ...affected],
  };
});

// 点击条目：组件和引用都能成为焦点
function focus(id) {
  if (!id) return;
  focusId.value = id;
  if (entries.value.get(id)?.kind === 'node') props.selection.select(id);
}

// 在画布中选中整条影响链，多选描边就是"点亮"
function highlight() {
  const ids = (detail.value?.highlight || []).filter((id) => props.store.getNode(id));
  if (!ids.length) return;
  props.selection.select(ids[0]);
  ids.slice(1).forEach((id) => props.selection.select(id, true));
  ElMessage.success(`已在画布中选中 ${ids.length} 个节点`);
}
</script>

<style scoped>
.flow {
  display: flex;
  flex-direction: column;
  gap: 10px;
  height: 100%;
}
.flow__meta {
  margin: 0;
  font-size: 12px;
  color: #8c959f;
}
.flow__body {
  flex: 1;
  min-height: 0;
  display: flex;
  gap: 12px;
}
.flow__side {
  width: 236px;
  min-width: 236px;
  display: flex;
  flex-direction: column;
  border: 1px solid #e4e8ee;
  border-radius: 8px;
  overflow: hidden;
}
.flow__tabs {
  display: flex;
  border-bottom: 1px solid #e4e8ee;
}
.flow__tabs button {
  flex: 1;
  padding: 8px 0;
  border: none;
  background: #fff;
  font-size: 12px;
  color: #57606a;
  cursor: pointer;
}
.flow__tabs button.active {
  color: #1677ff;
  box-shadow: inset 0 -2px 0 #1677ff;
}
.flow__list {
  flex: 1;
  margin: 0;
  padding: 4px;
  list-style: none;
  overflow: auto;
}
.flow__row {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  padding: 6px 8px;
  border: none;
  border-radius: 6px;
  background: transparent;
  font-size: 12px;
  color: #3d444d;
  text-align: left;
  cursor: pointer;
}
.flow__row:hover {
  background: #f5f8ff;
}
.flow__row.active {
  background: #e8f0ff;
  color: #1677ff;
}
.flow__kind {
  flex: none;
  padding: 0 5px;
  border-radius: 4px;
  background: #f0f2f5;
  color: #57606a;
  font-size: 11px;
  line-height: 16px;
}
.flow__kind--node {
  background: #e8f0ff;
  color: #1677ff;
}
.flow__kind--state {
  background: #fff7e6;
  color: #b45309;
}
.flow__kind--source {
  background: #e8f5e9;
  color: #1a7f37;
}
.flow__kind--channel {
  background: #f3e8ff;
  color: #7c3aed;
}
.flow__kind--bare {
  background: #ffeceb;
  color: #cf1322;
}
.flow__name {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.flow__detail {
  flex: 1;
  min-width: 0;
  padding: 4px 2px;
  overflow: auto;
}
.flow__title {
  margin: 0;
  font-size: 16px;
}
.flow__sub {
  margin: 4px 0 12px;
  font-size: 12px;
  color: #8c959f;
}
.flow__group {
  margin-bottom: 14px;
}
.flow__group-title {
  margin: 0 0 6px;
  font-size: 12px;
  font-weight: 600;
  color: #57606a;
}
.flow__items {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.flow__item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 6px 8px;
  border: 1px solid #e4e8ee;
  border-radius: 6px;
  background: #fafbfc;
  font-size: 12px;
  color: #3d444d;
  text-align: left;
  cursor: pointer;
}
.flow__item:hover {
  border-color: #b6d0ff;
  background: #f5f8ff;
}
.flow__item-label {
  font-family: ui-monospace, 'SFMono-Regular', Consolas, monospace;
  font-size: 12px;
  color: #1f2328;
}
.flow__hint {
  margin-left: auto;
  font-style: normal;
  font-size: 11px;
  color: #8c959f;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 52%;
}
.flow__group-empty,
.flow__empty {
  margin: 0;
  padding: 10px 0;
  font-size: 12px;
  color: #8c959f;
}
.flow__actions {
  display: flex;
  justify-content: flex-end;
}
</style>
