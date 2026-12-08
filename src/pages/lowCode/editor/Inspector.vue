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
          <FieldRow :field="dataField" :model-value="node.data" @update:model-value="onData" />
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
import FieldRow from './FieldRow.vue';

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
    .filter((field) => isFieldVisible(field, node.value?.props)),
);
const styleFields = computed(() =>
  STYLE_FIELDS.map((field) => ({ ...field, section: 'style' })).filter((field) =>
    isFieldVisible(field, node.value?.style),
  ),
);
const eventField = { section: 'events', name: 'events', label: '事件', control: CONTROL.EVENT_LIST };
const dataField = { section: 'data', name: 'data', label: '数据源', control: CONTROL.DATA_SOURCE };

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

// 事件动作的目标节点下拉数据
const allNodes = computed(() => {
  const list = [];
  void props.store.meta.version; // 依赖文档版本，增删节点后刷新
  walk(props.store.root, (item) => {
    list.push({ id: item.id, title: props.registry.get(item.type)?.title || item.type });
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
