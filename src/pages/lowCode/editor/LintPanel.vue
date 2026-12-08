<template>
  <el-drawer
    :model-value="visible"
    title="DSL 诊断"
    size="560px"
    @update:model-value="emit('update:visible', $event)"
  >
    <div class="lint">
      <div class="lint__cards">
        <div class="lint__card lint__card--error">
          <span>错误</span>
          <b>{{ report.counts.error }}</b>
        </div>
        <div class="lint__card lint__card--warn">
          <span>警告</span>
          <b>{{ report.counts.warning }}</b>
        </div>
        <div class="lint__card">
          <span>可自动修复</span>
          <b>{{ report.counts.fixable }}</b>
        </div>
      </div>

      <p class="lint__tip">
        诊断直接读 DSL 的引用图，不执行页面：语法错误、悬空动作、未定义状态、死通道都能在运行前发现。
      </p>

      <p class="lint__meta">{{ analysisText }}</p>

      <div class="lint__actions">
        <el-button size="small" type="primary" :disabled="!report.counts.fixable" @click="fixAll">
          一键修复
        </el-button>
        <el-button v-if="!report.issues.length" size="small" @click="injectExample">
          注入示例问题
        </el-button>
      </div>

      <ul v-if="report.issues.length" class="lint__list">
        <li
          v-for="(issue, index) in report.issues"
          :key="index"
          class="lint__item"
          :class="`lint__item--${issue.level}`"
          @click="locate(issue)"
        >
          <div class="lint__head">
            <span class="lint__rule">{{ ruleTitle(issue.rule) }}</span>
            <span v-if="issue.fixable" class="lint__badge">可修复</span>
            <span class="lint__level">{{ issue.level === 'error' ? '错误' : '警告' }}</span>
          </div>
          <p class="lint__message">{{ issue.message }}</p>
          <code class="lint__path">{{ issue.path }}</code>
        </li>
      </ul>
      <p v-else class="lint__empty">没有发现问题，这份 DSL 的引用关系是自洽的。</p>

      <h4 class="lint__title">覆盖规则</h4>
      <ul class="lint__rules">
        <li v-for="(meta, name) in RULES" :key="name" class="lint__rule-row">
          <span class="lint__rule-name">{{ meta.title }}</span>
          <span class="lint__count">{{ countOf(name) }}</span>
        </li>
      </ul>
    </div>
  </el-drawer>
</template>

<script setup>
import { computed } from 'vue';
import { ElMessage } from 'element-plus';
import { applyFixes, lint, RULES } from '../core/analyzer';
import { walk } from '../core/tree';

const props = defineProps({
  visible: { type: Boolean, default: false },
  store: { type: Object, required: true },
  commands: { type: Object, required: true },
  selection: { type: Object, required: true },
  registry: { type: Object, required: true },
});
const emit = defineEmits(['update:visible']);

// 依赖版本号重新诊断：文档本身不是响应式的，靠 version 触发
const report = computed(() => {
  void props.store.meta.version;
  return lint(props.store.root, { registry: props.registry });
});

const analysisText = computed(() => {
  const { analysis } = report.value;
  const refCount = Object.keys(analysis.byRef).length;
  return `静态分析：${analysis.nodes.filter((item) => item.kind === 'node').length} 个节点 · ${refCount} 条引用 · ${analysis.edges.length} 条依赖边`;
});

// 规则命中数：面板底部把每条规则的覆盖情况都列出来
function countOf(rule) {
  return report.value.issues.filter((item) => item.rule === rule).length;
}

function ruleTitle(rule) {
  return RULES[rule]?.title || rule;
}

// 点击问题定位到画布节点，属性面板会同步切过去
function locate(issue) {
  if (issue.nodeId && props.store.getNode(issue.nodeId)) {
    props.selection.select(issue.nodeId);
    ElMessage.info('已选中问题所在节点');
  }
}

// 一键修复：整份替换文档，因此可撤销
function fixAll() {
  const result = applyFixes(props.store.root, report.value.issues);
  if (!result.applied.length) {
    ElMessage.info('没有可以自动修复的问题');
    return;
  }
  props.commands.replaceDocument(result.doc, `自动修复 ${result.applied.length} 处`);
  ElMessage.success(`已修复 ${result.applied.length} 处问题，可用「撤销」回退`);
}

// 演示用：给第一个按钮加一条指向不存在节点的动作
function injectExample() {
  let buttonId = '';
  walk(props.store.root, (node) => {
    if (!buttonId && node.type === 'LcButton') buttonId = node.id;
  });
  if (!buttonId) {
    ElMessage.info('画布里没有按钮，先放一个按钮再试');
    return;
  }
  const node = props.store.getNode(buttonId);
  const events = JSON.parse(JSON.stringify(node.events || []));
  events.push({
    on: 'click',
    actions: [{ type: 'setProps', target: 'missing_node', payload: { text: '这个动作指向已删除的节点' } }],
  });
  props.commands.updateEvents(buttonId, events);
  ElMessage.success('已注入一处悬空引用，点「一键修复」即可移除');
}
</script>

<style scoped>
.lint {
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.lint__cards {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 8px;
}
.lint__card {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px;
  border: 1px solid #e4e8ee;
  border-radius: 8px;
  background: #fafbfc;
}
.lint__card span {
  font-size: 12px;
  color: #8c959f;
}
.lint__card b {
  font-size: 20px;
  line-height: 1.2;
  color: #1677ff;
}
.lint__card--error b {
  color: #cf1322;
}
.lint__card--warn b {
  color: #b45309;
}
.lint__tip,
.lint__meta {
  margin: 0;
  font-size: 12px;
  color: #8c959f;
  line-height: 1.6;
}
.lint__actions {
  display: flex;
  gap: 8px;
}
.lint__list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.lint__item {
  padding: 10px;
  border: 1px solid #e4e8ee;
  border-left-width: 3px;
  border-radius: 8px;
  cursor: pointer;
  background: #fff;
  transition: background 0.15s;
}
.lint__item:hover {
  background: #f5f8ff;
}
.lint__item--error {
  border-left-color: #cf1322;
}
.lint__item--warning {
  border-left-color: #d48806;
}
.lint__head {
  display: flex;
  align-items: center;
  gap: 6px;
}
.lint__rule {
  font-size: 13px;
  font-weight: 600;
}
.lint__level {
  margin-left: auto;
  font-size: 11px;
  color: #8c959f;
}
.lint__badge {
  padding: 0 6px;
  border-radius: 8px;
  background: #e8f5e9;
  color: #1a7f37;
  font-size: 11px;
  line-height: 16px;
}
.lint__message {
  margin: 6px 0 4px;
  font-size: 12px;
  color: #3d444d;
  line-height: 1.6;
}
.lint__path {
  font-family: ui-monospace, 'SFMono-Regular', Consolas, monospace;
  font-size: 11px;
  color: #8c959f;
  word-break: break-all;
}
.lint__empty {
  padding: 20px 0;
  text-align: center;
  font-size: 12px;
  color: #8c959f;
}
.lint__title {
  margin: 4px 0 0;
  font-size: 13px;
  font-weight: 600;
}
.lint__rules {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.lint__rule-row {
  display: flex;
  justify-content: space-between;
  padding: 5px 8px;
  border-radius: 6px;
  background: #fafbfc;
  font-size: 12px;
  color: #3d444d;
}
.lint__count {
  font-family: ui-monospace, monospace;
  color: #8c959f;
}
</style>
