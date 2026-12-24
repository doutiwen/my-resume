<template>
  <aside class="inspector">
    <div v-if="!node" class="inspector__empty">
      <p>选中画布中的节点，或点击左侧图层</p>
    </div>

    <template v-else>
      <div class="inspector__head">
        <div>
          <strong>{{ manifest?.title || node.type }}</strong>
          <div class="inspector__id">{{ node.id }}</div>
        </div>
        <el-button size="small" text type="danger" :disabled="node.meta?.locked" @click="removeCurrent">
          删除
        </el-button>
      </div>

      <el-collapse v-model="activeSections" class="inspector__body">
        <el-collapse-item title="基础" name="meta">
          <FieldRow
            v-for="field in metaFields"
            :key="field.name"
            :field="field"
            :model-value="node.meta?.[field.name]"
            @update:model-value="onMeta(field, $event)"
          />
        </el-collapse-item>

        <el-collapse-item v-if="isRoot" title="页面状态" name="page">
          <FieldRow
            :field="pageStateField"
            :model-value="node.state || {}"
            @update:model-value="onPageState"
          />
        </el-collapse-item>

        <el-collapse-item v-if="contentFields.length" title="内容" name="props">
          <FieldRow
            v-for="field in contentFields"
            :key="field.name"
            :field="field"
            :model-value="node.props?.[field.name]"
            :extra="field.control === CONTROL.COLUMNS ? contentExtra : undefined"
            @update:model-value="onContent(field, $event)"
          />
        </el-collapse-item>

        <el-collapse-item title="样式" name="style">
          <FieldRow
            v-for="field in styleFields"
            :key="field.name"
            :field="field"
            :model-value="node.style?.[field.name]"
            @update:model-value="onStyle(field, $event)"
          />
        </el-collapse-item>

        <el-collapse-item title="交互" name="events">
          <FieldRow
            :key="node.id"
            :field="eventField"
            :model-value="node.events || []"
            :extra="{ nodes: allNodes }"
            @update:model-value="onEvents"
          />
        </el-collapse-item>

        <el-collapse-item title="数据" name="data">
          <FieldRow
            :field="dataField"
            :model-value="node.data"
            :extra="dataExtra"
            @update:model-value="onData"
          />
        </el-collapse-item>

        <el-collapse-item title="循环" name="repeat">
          <FieldRow
            v-for="field in visibleRepeatFields"
            :key="field.name"
            :field="field"
            :model-value="repeatModel[field.name]"
            @update:model-value="onRepeat(field, $event)"
          />
          <p class="inspector__tip">
            循环数据是表达式（如 sources.rows、data），子节点里用
            <code>{{ repeatModel.itemName }}</code> 取当前项。
          </p>
        </el-collapse-item>
      </el-collapse>
    </template>
  </aside>
</template>

<script setup>
import { computed, onBeforeUnmount, shallowRef, watch } from 'vue';
import { CONTROL, STYLE_FIELDS, walk } from '../core/index.js';
import { insertFieldRef, collectSources } from '../core/datasource';
import FieldRow from './FieldRow.vue';
import { getInsertionPoint, rememberInsertionPoint } from './insertion-point';

const props = defineProps({
  store: { type: Object, required: true },
  commands: { type: Object, required: true },
  selection: { type: Object, required: true },
  registry: { type: Object, required: true },
});

const activeSections = shallowRef(['meta', 'page', 'props', 'style', 'events', 'data']);
const node = shallowRef(null);
let unsubscribe = null;

// 选中变化时重订阅；属性面板始终跟随文档最新值
watch(
  () => props.selection.state.selectedId,
  (id) => {
    unsubscribe?.();
    unsubscribe = null;
    if (!id) {
      node.value = null;
      return;
    }
    node.value = props.store.getSnapshot(id);
    unsubscribe = props.store.subscribe(id, (snapshot) => {
      node.value = snapshot;
    });
  },
  { immediate: true },
);

onBeforeUnmount(() => unsubscribe?.());

const manifest = computed(() => (node.value ? props.registry.get(node.value.type) : null));

// 字段联动：满足 visibleWhen 条件才显示；undefined 按 emptyValue 兜底
function isFieldVisible(field, source) {
  const condition = field.visibleWhen;
  if (!condition) return true;
  const raw = source?.[condition.field];
  const actual = raw === undefined ? condition.emptyValue : raw;
  return actual === condition.equals;
}

const contentFields = computed(() =>
  (manifest.value?.propsSchema || [])
    .filter((field) => field.section === 'props')
    .filter((field) => isFieldVisible(field, node.value?.props))
    // 带上节点 id，文本控件据此把光标位置记到正确节点名下
    .map((field) => ({ ...field, ownerId: node.value?.id })),
);
const styleFields = computed(() =>
  STYLE_FIELDS.map((field) => ({ ...field, section: 'style' })).filter((field) =>
    isFieldVisible(field, node.value?.style),
  ),
);
// 列配置控件需要当前节点的数据源样本，用于"从数据源生成列"
const contentExtra = computed(() => ({
  nodeId: node.value?.id || '',
  data: node.value?.data || null,
}));

const eventField = { section: 'events', name: 'events', label: '事件', control: CONTROL.EVENT_LIST };
const dataField = { section: 'data', name: 'data', label: '数据源', control: CONTROL.DATA_SOURCE };

// 文本字段：数据源向导里点字段时写进这里的文案（文本、按钮等组件都用 text 承载内容）
const textField = computed(
  () =>
    (manifest.value?.propsSchema || []).find(
      (field) => field.section === 'props' && field.name === 'text',
    ) || null,
);

// 数据源向导的上下文：当前节点可写文本时提供插入，否则只保留复制；
// sources 是文档里已命名的数据源，面板可直接复用同一份配置
const dataExtra = computed(() => ({
  nodeId: node.value?.id || '',
  target: textField.value?.label || '',
  insertRef: textField.value ? insertRef : null,
  sources: collectSources(props.store.root, { excludeId: node.value?.id || '' }),
}));

// 向导点字段：按记录的光标插到文本里，没有光标就追加
function insertRef(ref) {
  const field = textField.value;
  const current = node.value;
  if (!field || !current) return '';
  const before = String(current.props?.[field.name] ?? '');
  const { text, caret } = insertFieldRef(before, ref, getInsertionPoint(current.id, field.name));
  props.commands.updateProps(current.id, { [field.name]: text });
  // 光标跟着引用走，连续点多个字段时按点击顺序往后拼
  rememberInsertionPoint({ nodeId: current.id, field: field.name, start: caret, end: caret });
  return `已插入到「${field.label}」`;
}

// 循环配置：list 是表达式，其余是循环体内的局部变量名
const repeatFields = [
  { section: 'repeat', name: 'enabled', label: '启用循环', control: CONTROL.SWITCH },
  {
    section: 'repeat',
    name: 'list',
    label: '循环数据表达式',
    control: CONTROL.INPUT,
    placeholder: 'sources.rows 或 data',
    visibleWhen: { field: 'enabled', equals: true },
  },
  {
    section: 'repeat',
    name: 'itemName',
    label: '当前项变量名',
    control: CONTROL.INPUT,
    placeholder: 'item',
    visibleWhen: { field: 'enabled', equals: true },
  },
  {
    section: 'repeat',
    name: 'indexName',
    label: '下标变量名',
    control: CONTROL.INPUT,
    placeholder: 'index',
    visibleWhen: { field: 'enabled', equals: true },
  },
  {
    section: 'repeat',
    name: 'keyField',
    label: 'key 字段（保证重排稳定）',
    control: CONTROL.INPUT,
    placeholder: 'id',
    visibleWhen: { field: 'enabled', equals: true },
  },
];

// 面板始终按"已归一化"的形状展示，缺省值不写回文档
const repeatModel = computed(() => {
  const repeat = node.value?.repeat;
  return {
    enabled: !!repeat,
    list: repeat?.list || '',
    itemName: repeat?.itemName || 'item',
    indexName: repeat?.indexName || 'index',
    keyField: repeat?.keyField || 'id',
  };
});

const visibleRepeatFields = computed(() =>
  repeatFields.filter((field) => isFieldVisible(field, repeatModel.value)),
);

function onRepeat(field, value) {
  const model = repeatModel.value;
  const next = { ...model, [field.name]: value };
  // 关闭循环时移除整个字段，文档里不保留空配置
  if (!next.enabled) {
    props.commands.updateRepeat(node.value.id, null);
    return;
  }
  props.commands.updateRepeat(node.value.id, {
    list: String(next.list || '').trim(),
    itemName: next.itemName || 'item',
    indexName: next.indexName || 'index',
    keyField: next.keyField || 'id',
  });
}

// 节点级基础信息：名称、锁定、隐藏
const metaFields = [
  { section: 'meta', name: 'name', label: '节点名称', control: CONTROL.INPUT },
  { section: 'meta', name: 'locked', label: '锁定（不可选中/拖动）', control: CONTROL.SWITCH },
  { section: 'meta', name: 'hidden', label: '隐藏（预览不渲染）', control: CONTROL.SWITCH },
];

// 页面级共享状态：仅根节点展示
const pageStateField = {
  section: 'page',
  name: 'state',
  label: '页面状态（初始值）',
  control: CONTROL.JSON,
};

const isRoot = computed(() => !!node.value && node.value.id === props.store.root.id);

function onPageState(value) {
  props.commands.updatePageState(value || {});
}

// 事件动作的目标节点下拉数据；多页容器带上已配置的页面，便于"切换页面"选页
const allNodes = computed(() => {
  const list = [];
  void props.store.meta.version; // 依赖文档版本，增删节点后刷新
  walk(props.store.root, (item) => {
    const pages = Array.isArray(item.props?.pages) ? item.props.pages : null;
    list.push({
      id: item.id,
      title: props.registry.get(item.type)?.title || item.type,
      ...(pages ? { pages } : {}),
    });
  });
  return list;
});

function onMeta(field, value) {
  props.commands.updateMeta(node.value.id, { [field.name]: value });
}

function onContent(field, value) {
  props.commands.updateProps(node.value.id, { [field.name]: value });
}

function onStyle(field, value) {
  props.commands.updateStyle(node.value.id, { [field.name]: value });
}

function onEvents(events) {
  props.commands.updateEvents(node.value.id, events);
}

function onData(data) {
  props.commands.updateData(node.value.id, data);
}

function removeCurrent() {
  const id = node.value?.id;
  if (!id) return;
  props.commands.removeNode(id);
  props.selection.clear();
}
</script>

<style scoped>
.inspector {
  width: 300px;
  min-width: 300px;
  border-left: 1px solid #e4e8ee;
  background: #fff;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.inspector__empty {
  padding: 32px 20px;
  color: #8c959f;
  font-size: 13px;
  text-align: center;
}
.inspector__head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  padding: 12px 16px;
  border-bottom: 1px solid #e4e8ee;
}
.inspector__id {
  margin-top: 2px;
  font-size: 11px;
  color: #8c959f;
  font-family: ui-monospace, monospace;
}
.inspector__body {
  flex: 1;
  overflow: auto;
  padding: 0 16px;
  border-top: none;
}
.inspector__tip {
  margin: 0 0 6px;
  font-size: 11px;
  line-height: 1.6;
  color: #8c959f;
}
.inspector__tip code {
  padding: 0 3px;
  border-radius: 3px;
  background: #f2f4f7;
  font-family: ui-monospace, Consolas, monospace;
}
</style>
