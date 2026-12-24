<template>
  <div class="action-editor">
    <!-- 修改属性 / 写入状态：键值对编辑，值自动识别数字/布尔/JSON -->
    <template v-if="action.type === 'setProps' || action.type === 'setState'">
      <div v-for="row in rows" :key="row.key" class="action-editor__row">
        <el-input
          :model-value="row.key"
          size="small"
          placeholder="属性名"
          class="action-editor__key"
          @update:model-value="renameKey(row.key, $event)"
        />
        <el-input
          :model-value="row.text"
          size="small"
          placeholder="值"
          class="action-editor__value"
          @update:model-value="setValue(row.key, $event)"
        />
        <el-button size="small" text @click="removeKey(row.key)">×</el-button>
      </div>
      <el-button size="small" text type="primary" @click="addKey">+ 属性</el-button>
    </template>

    <!-- 跳转 -->
    <el-input
      v-else-if="action.type === 'navigate'"
      :model-value="action.payload?.to"
      size="small"
      placeholder="目标地址，如 /home"
      @update:model-value="patchPayload({ to: $event })"
    />

    <!-- 发起请求 -->
    <template v-else-if="action.type === 'request'">
      <el-input
        :model-value="action.payload?.url"
        size="small"
        placeholder="接口地址"
        @update:model-value="patchPayload({ url: $event })"
      />
      <el-select
        :model-value="action.payload?.method || 'GET'"
        size="small"
        style="width: 90px"
        @update:model-value="patchPayload({ method: $event })"
      >
        <el-option label="GET" value="GET" />
        <el-option label="POST" value="POST" />
      </el-select>
      <el-input
        :model-value="action.payload?.channel"
        size="small"
        placeholder="成功后广播的通道（可选）"
        @update:model-value="patchPayload({ channel: $event })"
      />
    </template>

    <!-- 切换页面：目标多页容器里配置过的页面 -->
    <template v-else-if="action.type === 'switchPage'">
      <el-select
        v-if="pageOptions.length"
        :model-value="action.payload?.page"
        size="small"
        placeholder="选择目标页面"
        @update:model-value="patchPayload({ page: $event })"
      >
        <el-option
          v-for="page in pageOptions"
          :key="page.key"
          :label="`${page.title}（${page.key}）`"
          :value="page.key"
        />
      </el-select>
      <el-input
        v-else
        :model-value="action.payload?.page"
        size="small"
        placeholder="页面 key，如 page2"
        @update:model-value="patchPayload({ page: $event })"
      />
      <p v-if="!pageOptions.length" class="action-editor__tip">
        在上方「目标节点」选中多页容器即可选页，也可以直接填 page1~page6
      </p>
    </template>

    <!-- 发送消息：作用域 + 容器 + 通道名 -->
    <template v-else>
      <el-select
        :model-value="scope"
        size="small"
        style="width: 96px"
        @update:model-value="setScope"
      >
        <el-option label="全局" value="page" />
        <el-option label="容器内" value="container" />
      </el-select>
      <el-input
        v-if="scope === 'container'"
        :model-value="containerId"
        size="small"
        placeholder="容器节点 id"
        style="width: 118px"
        @update:model-value="setContainer"
      />
      <el-input
        :model-value="name"
        size="small"
        placeholder="通道名，如 refresh"
        @update:model-value="setName"
      />
      <el-input
        :model-value="action.payload?.value"
        size="small"
        placeholder="携带的值（可选）"
        @update:model-value="patchPayload({ value: $event })"
      />
    </template>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import { composeChannel, normalizeChannel } from '../../core/channel';

const props = defineProps({
  action: { type: Object, required: true },
  // 面板注入：nodes 用于切换页面时列出目标容器已配置的页面
  extra: { type: Object, default: () => ({}) },
});
const emit = defineEmits(['update']);

// 切换页面的候选页：来自目标多页容器的 props.pages
const pageOptions = computed(() => {
  const nodes = props.extra?.nodes || [];
  const target = nodes.find((node) => node.id === props.action.target);
  const pages = Array.isArray(target?.pages) ? target.pages : [];
  return pages
    .map((page, index) => {
      if (page && typeof page === 'object') {
        return {
          key: String(page.key || `page${index + 1}`),
          title: String(page.title || page.key || `页面 ${index + 1}`),
        };
      }
      return { key: String(page), title: String(page) };
    })
    .filter((page) => /^page[1-6]$/.test(page.key));
});

// ---------- 消息通道的结构化编辑 ----------
const initial = normalizeChannel(props.action.payload?.channel);
const scope = ref(initial.scope);
const containerId = ref(initial.containerId);
const name = ref(initial.name);

function currentChannel() {
  return composeChannel({ scope: scope.value, containerId: containerId.value, name: name.value });
}

// 外部（撤销、切换动作）改了通道时才回填，避免输入过程中被打断
watch(
  () => props.action.payload?.channel,
  (value) => {
    if (value === currentChannel()) return;
    const info = normalizeChannel(value);
    scope.value = info.scope;
    containerId.value = info.containerId;
    name.value = info.name;
  },
);

function commitChannel() {
  patchPayload({ channel: currentChannel() });
}

function setScope(next) {
  scope.value = next;
  if (next === 'page') containerId.value = '';
  commitChannel();
}

function setContainer(value) {
  containerId.value = value;
  commitChannel();
}

function setName(value) {
  name.value = value;
  commitChannel();
}

// 值转文本：字符串原样，其它类型走 JSON
function formatValue(value) {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

// 文本转值：优先按 JSON 解析，失败当字符串
function parseValue(text) {
  if (text === '') return '';
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

const rows = computed(() =>
  Object.keys(props.action.payload || {}).map((key) => ({
    key,
    text: formatValue(props.action.payload[key]),
  })),
);

function emitPayload(payload) {
  emit('update', { ...props.action, payload });
}

function renameKey(oldKey, newKey) {
  if (!newKey || newKey === oldKey) return;
  const source = props.action.payload || {};
  const next = {};
  for (const key of Object.keys(source)) {
    next[key === oldKey ? newKey : key] = source[key];
  }
  emitPayload(next);
}

function setValue(key, text) {
  emitPayload({ ...(props.action.payload || {}), [key]: parseValue(text) });
}

function addKey() {
  const payload = props.action.payload || {};
  let index = Object.keys(payload).length + 1;
  let key = `prop${index}`;
  while (key in payload) {
    index += 1;
    key = `prop${index}`;
  }
  emitPayload({ ...payload, [key]: '' });
}

function removeKey(key) {
  const payload = { ...(props.action.payload || {}) };
  delete payload[key];
  emitPayload(payload);
}

function patchPayload(partial) {
  emitPayload({ ...(props.action.payload || {}), ...partial });
}
</script>

<style scoped>
.action-editor {
  display: flex;
  flex-direction: column;
  gap: 4px;
  width: 100%;
}
.action-editor__row {
  display: flex;
  gap: 4px;
  align-items: center;
}
.action-editor__key {
  width: 96px;
}
.action-editor__value {
  flex: 1;
}
.action-editor__tip {
  margin: 0;
  font-size: 11px;
  line-height: 1.5;
  color: #8c959f;
}
</style>
