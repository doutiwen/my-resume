<template>
  <div class="data-source">
    <el-input
      :model-value="modelValue?.name"
      size="small"
      placeholder="数据源名称（供 {{ sources.名称 }} 引用）"
      @update:model-value="patch({ name: $event })"
    />
    <el-select :model-value="kind" size="small" style="width: 100%" @update:model-value="changeKind">
      <el-option label="静态数据" value="static" />
      <el-option label="HTTP 请求" value="http" />
      <el-option label="表达式" value="expr" />
    </el-select>

    <!-- 复用已有数据源：复制配置后与来源节点共用同一次请求 -->
    <el-select
      v-if="reusable.length"
      :model-value="''"
      size="small"
      style="width: 100%"
      placeholder="复用已有数据源"
      @update:model-value="reuse"
    >
      <el-option
        v-for="item in reusable"
        :key="item.name"
        :label="reuseLabel(item)"
        :value="item.name"
      />
    </el-select>

    <div v-if="kind === 'http'" class="data-source__body">
      <el-input
        :model-value="modelValue?.url"
        size="small"
        placeholder="接口地址，如 /api/orders"
        @update:model-value="patch({ url: $event })"
      />
      <div class="data-source__row">
        <el-select :model-value="method" size="small" class="data-source__method" @update:model-value="patch({ method: $event })">
          <el-option label="GET" value="GET" />
          <el-option label="POST" value="POST" />
        </el-select>
        <el-input
          :model-value="modelValue?.pick"
          size="small"
          placeholder="取值路径，如 data.list（可空）"
          @update:model-value="patch({ pick: $event })"
        />
      </div>
      <p class="data-source__label">查询参数</p>
      <KeyValueEditor
        :model-value="modelValue?.params"
        key-placeholder="参数名"
        value-placeholder="值"
        @update:model-value="patch({ params: $event })"
      />
      <p class="data-source__label">请求头</p>
      <KeyValueEditor
        :model-value="modelValue?.headers"
        key-placeholder="Header"
        value-placeholder="值"
        @update:model-value="patch({ headers: $event })"
      />
      <div class="data-source__trial">
        <el-button size="small" :loading="trial.status === 'loading'" @click="trialRequest">
          试请求
        </el-button>
        <span v-if="trial.status !== 'idle'" :class="['data-source__trial-msg', `is-${trial.status}`]">
          {{ trial.message }}
        </span>
      </div>
      <pre v-if="trial.body" class="data-source__trial-body">{{ trial.body }}</pre>
      <el-input
        :model-value="modelValue?.sample"
        type="textarea"
        :rows="4"
        placeholder="粘贴示例响应 JSON，自动推断可引用字段"
        @update:model-value="patch({ sample: $event })"
      />
      <p v-if="sampleError" class="data-source__error">{{ sampleError }}</p>
      <template v-else-if="fields.length">
        <div class="data-source__fields">
          <div
            v-for="item in fields"
            :key="item.path"
            class="data-source__field"
            @click.self="useField(item)"
          >
            <button
              type="button"
              class="data-source__insert"
              :title="canInsert ? `插入到「${target}」` : '复制引用'"
              @click="useField(item)"
            >
              <code>{{ item.ref || item.label }}</code>
              <span>{{ item.type }}</span>
            </button>
            <button
              v-if="item.ref"
              type="button"
              class="data-source__copy"
              title="复制引用"
              @click.stop="copyField(item)"
            >
              复制
            </button>
          </div>
        </div>
        <p class="data-source__tip">{{ hint || defaultHint }}</p>
      </template>
    </div>

    <div v-else-if="kind === 'static'" class="data-source__body">
      <JsonControl
        :field="field"
        :model-value="modelValue?.value"
        @update:model-value="patch({ value: $event })"
      />
    </div>

    <div v-else class="data-source__body">
      <el-input
        :model-value="modelValue?.expr"
        size="small"
        placeholder="如 {{ data.title }}"
        @update:model-value="patch({ expr: $event })"
      />
    </div>
  </div>
</template>

<script setup>
import { computed, ref, watch } from 'vue';
import JsonControl from './JsonControl.vue';
import KeyValueEditor from './KeyValueEditor.vue';
import { copyText } from '../share';
import { createRequest } from '../request';
import { fieldRef, flattenFields, parseSample } from '../../core/datasource';

const props = defineProps({
  field: { type: Object, required: true },
  modelValue: { type: Object, default: null },
  // 面板注入的上下文：insertRef 存在说明当前节点有可写入的文本
  extra: { type: Object, default: () => ({}) },
});
const emit = defineEmits(['update:modelValue']);

const kind = computed(() => props.modelValue?.kind || 'static');
const method = computed(() => (props.modelValue?.method === 'POST' ? 'POST' : 'GET'));
const canInsert = computed(() => typeof props.extra?.insertRef === 'function');
const target = computed(() => props.extra?.target || '文本');
const hint = ref('');

// 试请求：面板里直接验证接口，成功后把返回填进示例响应
const request = createRequest({ timeout: 8000 });
const trial = ref({ status: 'idle', message: '', body: '' });
const idleTrial = () => ({ status: 'idle', message: '', body: '' });

// 可复用的数据源：排除当前节点自己的配置，避免自我覆盖
const reusable = computed(() =>
  (props.extra?.sources || []).filter((item) => item.name && item.name !== props.modelValue?.name),
);

function reuseLabel(item) {
  const tail = item.kind === 'http' ? item.url || '未填地址' : item.kind === 'expr' ? '表达式' : '静态值';
  return `${item.name} · ${tail}${item.count > 1 ? `（${item.count} 处）` : ''}`;
}

// 复用：整份复制配置（含名称），这样 sources 引用与请求缓存都能共用
function reuse(name) {
  const source = (props.extra?.sources || []).find((item) => item.name === name);
  if (!source) return;
  const { count, nodeId, ...config } = source;
  emit('update:modelValue', { ...config });
  hint.value = `已复用「${name}」，多个节点共用同一次请求`;
}

// 换节点或改配置后旧提示失效；按值比较，文档快照换引用时不误清提示
watch(
  () =>
    `${props.extra?.nodeId || ''}|${props.modelValue?.kind || ''}|${props.modelValue?.sample || ''}`,
  () => {
    hint.value = '';
  },
);

// 换节点时上一次的试请求结果不再适用
watch(
  () => props.extra?.nodeId,
  () => {
    trial.value = idleTrial();
  },
);

function changeKind(next) {
  // 切类型时只保留名称，其余配置属于各自的类型，不带到新类型里
  const name = props.modelValue?.name;
  emit('update:modelValue', { kind: next, ...(name ? { name } : {}) });
  hint.value = '';
}

// 局部更新，保留其它字段
function patch(partial) {
  // 改了地址/方法/参数/请求头，上一次的试请求结果就不再对应当前配置
  const affectsRequest = ['url', 'method', 'params', 'headers'].some((key) => key in partial);
  if (affectsRequest) trial.value = idleTrial();
  emit('update:modelValue', { ...(props.modelValue || {}), kind: kind.value, ...partial });
}

// 试请求：带上当前的查询参数与请求头，成功后自动填示例响应
async function trialRequest() {
  const url = String(props.modelValue?.url || '').trim();
  if (!url) {
    trial.value = { status: 'error', message: '先填写接口地址', body: '' };
    return;
  }
  trial.value = { status: 'loading', message: '请求中…', body: '' };
  try {
    const data = await request({
      url,
      method: method.value,
      params: props.modelValue?.params,
      headers: props.modelValue?.headers,
    });
    if (typeof data === 'string') {
      trial.value = { status: 'success', message: '返回不是 JSON，无法推断字段', body: data.slice(0, 2000) };
      return;
    }
    const text = JSON.stringify(data, null, 2);
    trial.value = { status: 'success', message: '请求成功，已填入示例响应', body: text.slice(0, 2000) };
    patch({ sample: text });
  } catch (error) {
    trial.value = { status: 'error', message: error?.message || '请求失败', body: '' };
  }
}

// 示例响应 → 字段清单；非法 JSON 只提示，不影响已保存的绑定
const parsed = computed(() => parseSample(props.modelValue?.sample));
const sampleError = computed(() => (parsed.value.ok ? '' : parsed.value.error));
const fields = computed(() => {
  if (!parsed.value.ok || parsed.value.value == null) return [];
  const name = props.modelValue?.name;
  return flattenFields(parsed.value.value).map((item) => ({
    ...item,
    ref: fieldRef(name, item.path),
  }));
});

const defaultHint = computed(() =>
  canInsert.value
    ? `点击字段插入到「${target.value}」，右侧可复制引用`
    : `点击字段复制引用，共 ${fields.value.length} 个`,
);

// 主操作：能插入就直接写进选中的文本，不能插入时退化成复制
function useField(item) {
  if (!item.ref) {
    hint.value = '先填写数据源名称，再使用字段';
    return;
  }
  if (canInsert.value) {
    const message = props.extra.insertRef(item.ref);
    if (message) {
      hint.value = `${message}：${item.ref}`;
      return;
    }
  }
  copyField(item);
}

async function copyField(item) {
  if (!item.ref) {
    hint.value = '先填写数据源名称，再复制引用';
    return;
  }
  const ok = await copyText(item.ref);
  hint.value = ok ? `已复制 ${item.ref}` : '复制失败，可手动选中';
}
</script>

<style scoped>
.data-source {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.data-source__body {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.data-source__row {
  display: flex;
  gap: 6px;
}
.data-source__method {
  width: 88px;
  flex: none;
}
.data-source__error {
  margin: 0;
  font-size: 12px;
  color: #cf1322;
}
.data-source__label {
  margin: 0;
  font-size: 11px;
  color: #8c959f;
}
.data-source__trial {
  display: flex;
  align-items: center;
  gap: 6px;
}
.data-source__trial-msg {
  font-size: 11px;
  line-height: 1.5;
  color: #8c959f;
}
.data-source__trial-msg.is-success {
  color: #1a7f37;
}
.data-source__trial-msg.is-error {
  color: #cf1322;
}
.data-source__trial-body {
  margin: 0;
  max-height: 140px;
  overflow: auto;
  padding: 6px 8px;
  border-radius: 4px;
  background: #0f172a;
  color: #e2e8f0;
  font-family: ui-monospace, Consolas, monospace;
  font-size: 11px;
  white-space: pre-wrap;
  word-break: break-all;
}
.data-source__fields {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: 220px;
  overflow: auto;
  padding: 4px;
  border: 1px solid #e4e8ee;
  border-radius: 4px;
  background: #fafbfc;
}
.data-source__field {
  display: flex;
  align-items: center;
  gap: 4px;
  border-radius: 3px;
  cursor: pointer;
}
.data-source__field:hover {
  background: #eef3ff;
}
.data-source__insert {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 3px 6px;
  border: none;
  border-radius: 3px;
  background: transparent;
  color: inherit;
  font-size: 11px;
  text-align: left;
  cursor: pointer;
}
.data-source__insert code {
  font-family: ui-monospace, Consolas, monospace;
  word-break: break-all;
}
.data-source__insert span {
  flex: none;
  color: #8c959f;
}
.data-source__copy {
  flex: none;
  padding: 2px 6px;
  border: 1px solid #d8dee6;
  border-radius: 3px;
  background: #fff;
  color: #57606a;
  font-size: 11px;
  cursor: pointer;
}
.data-source__copy:hover {
  border-color: #1677ff;
  color: #1677ff;
}
.data-source__tip {
  margin: 0;
  font-size: 11px;
  line-height: 1.6;
  color: #8c959f;
}
</style>
