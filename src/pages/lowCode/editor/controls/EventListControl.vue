<template>
  <div class="event-list">
    <div v-for="(binding, bindingIndex) in bindings" :key="bindingIndex" class="binding">
      <div class="binding__head">
        <el-select
          v-model="binding.on"
          size="small"
          style="width: 140px"
          filterable
          allow-create
          default-first-option
          @change="commit"
        >
          <el-option v-for="name in EVENT_OPTIONS" :key="name" :label="name" :value="name" />
          <el-option label="消息 refresh" value="message:refresh" />
          <el-option label="消息 reload" value="message:reload" />
        </el-select>
        <el-button size="small" text type="danger" @click="removeBinding(bindingIndex)">
          删除事件
        </el-button>
      </div>
      <p class="binding__hint">事件写 message:通道名；通道支持 page:xxx 与 container:节点id:xxx</p>

      <div v-for="(action, actionIndex) in binding.actions" :key="actionIndex" class="action">
        <div class="action__head">
          <el-select
            v-model="action.type"
            size="small"
            style="width: 104px"
            @change="onTypeChange(bindingIndex, actionIndex)"
          >
            <el-option
              v-for="option in ACTION_OPTIONS"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>
          <el-select
            v-model="action.target"
            size="small"
            clearable
            placeholder="目标节点"
            style="width: 110px"
            @change="commit"
          >
            <el-option
              v-for="node in extra?.nodes || []"
              :key="node.id"
              :label="`${node.title} ${node.id}`"
              :value="node.id"
            />
          </el-select>
          <el-button size="small" text @click="removeAction(bindingIndex, actionIndex)">×</el-button>
        </div>

        <ActionEditor
          :action="action"
          :extra="extra"
          @update="updateAction(bindingIndex, actionIndex, $event)"
        />
      </div>

      <el-button size="small" text type="primary" @click="addAction(bindingIndex)">
        + 添加动作
      </el-button>
    </div>

    <el-button size="small" type="primary" plain @click="addBinding">+ 添加事件</el-button>
  </div>
</template>

<script setup>
import { ref, watch } from 'vue';
import ActionEditor from './ActionEditor.vue';

const props = defineProps({
  field: { type: Object, required: true },
  modelValue: { type: Array, default: () => [] },
  extra: { type: Object, default: () => ({}) },
});
const emit = defineEmits(['update:modelValue']);

const EVENT_OPTIONS = [
  'click',
  'dblclick',
  'mouseenter',
  'change',
  'input',
  'submit',
  'close',
  'load',
];
const ACTION_OPTIONS = [
  { label: '修改属性', value: 'setProps' },
  { label: '写入状态', value: 'setState' },
  { label: '跳转链接', value: 'navigate' },
  { label: '切换页面', value: 'switchPage' },
  { label: '发送消息', value: 'emit' },
  { label: '发起请求', value: 'request' },
];

// 挂载时读取一次，之后以本地为准，避免每次输入都被外部回写打断
const bindings = ref(clone(props.modelValue));
let lastEmitted = JSON.stringify(props.modelValue || []);

function clone(value) {
  return JSON.parse(JSON.stringify(value || []));
}

// 外部变更（撤销、切换）才同步；自己提交产生的回写直接忽略，保持光标
watch(
  () => props.modelValue,
  (value) => {
    const incoming = JSON.stringify(value || []);
    if (incoming === lastEmitted) return;
    bindings.value = clone(value);
    lastEmitted = incoming;
  },
  { deep: true },
);

function commit() {
  const payload = clone(bindings.value);
  lastEmitted = JSON.stringify(payload);
  emit('update:modelValue', payload);
}

function updateAction(bindingIndex, actionIndex, action) {
  bindings.value[bindingIndex].actions[actionIndex] = action;
  commit();
}

// 切换动作类型时重置参数，避免残留上一种类型的字段
function onTypeChange(bindingIndex, actionIndex) {
  const current = bindings.value[bindingIndex].actions[actionIndex];
  bindings.value[bindingIndex].actions[actionIndex] = {
    type: current.type,
    target: current.target,
    payload: {},
  };
  commit();
}

function addBinding() {
  bindings.value.push({ on: 'click', actions: [{ type: 'setProps', payload: {} }] });
  commit();
}

function removeBinding(index) {
  bindings.value.splice(index, 1);
  commit();
}

function addAction(bindingIndex) {
  bindings.value[bindingIndex].actions.push({ type: 'setProps', payload: {} });
  commit();
}

function removeAction(bindingIndex, actionIndex) {
  bindings.value[bindingIndex].actions.splice(actionIndex, 1);
  commit();
}
</script>

<style scoped>
.event-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.binding {
  border: 1px solid #e4e8ee;
  border-radius: 6px;
  padding: 8px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.binding__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.binding__hint {
  margin: 0;
  font-size: 11px;
  line-height: 1.4;
  color: #8c959f;
}
.action {
  display: flex;
  flex-direction: column;
  gap: 4px;
  padding-top: 6px;
  border-top: 1px dashed #e4e8ee;
}
.action__head {
  display: flex;
  gap: 4px;
  align-items: center;
}
</style>
