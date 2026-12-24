<template>
  <el-drawer
    :model-value="visible"
    title="发布检查"
    size="560px"
    @update:model-value="emit('update:visible', $event)"
  >
    <div class="check">
      <div class="check__status" :class="`is-${summary.status}`">
        <span class="check__mark">{{ summary.mark }}</span>
        <div class="check__status-text">
          <h3>{{ summary.title }}</h3>
          <p>{{ summary.desc }}</p>
        </div>
      </div>

      <p class="check__tip">
        检查只读 DSL 引用图，不执行页面；点击问题可定位到画布节点。
        「发布」会生成可访问链接与离线 HTML。
      </p>

      <div class="check__actions">
        <el-button v-if="check.fixable" size="small" @click="fixAll">
          一键修复 {{ check.fixable }} 项
        </el-button>
        <el-button
          size="small"
          type="primary"
          :disabled="check.totals.errors > 0"
          @click="emit('publish')"
        >
          发布
        </el-button>
        <el-button
          size="small"
          :disabled="check.totals.errors > 0"
          @click="emit('export')"
        >
          导出 HTML
        </el-button>
      </div>

      <p v-if="check.totals.errors" class="check__block">
        还有 {{ check.totals.errors }} 个错误：先处理或点「一键修复」，发布按钮才会开放。
      </p>

      <ul class="check__list">
        <li
          v-for="group in check.groups"
          :key="group.key"
          class="group"
          :class="`is-${group.status}`"
        >
          <button
            type="button"
            class="group__head"
            :class="{ 'is-clickable': group.items.length }"
            @click="toggle(group)"
          >
            <span class="group__mark">{{ markOf(group.status) }}</span>
            <span class="group__body">
              <span class="group__title">{{ group.title }}</span>
              <span class="group__desc">{{ group.desc }}</span>
            </span>
            <span class="group__meta">{{ groupMeta(group) }}</span>
            <span
              v-if="group.items.length"
              class="group__chevron"
              :class="{ 'is-open': isOpen(group) }"
            >
              ▾
            </span>
          </button>

          <ul v-if="isOpen(group)" class="issues">
            <li
              v-for="(issue, index) in group.items"
              :key="`${issue.rule}-${index}`"
              class="issue"
              :class="`is-${issue.level}`"
              @click="locate(issue)"
            >
              <div class="issue__head">
                <span class="issue__rule">{{ ruleTitle(issue.rule) }}</span>
                <span v-if="issue.fixable" class="issue__badge">可修复</span>
                <span class="issue__level">{{ issue.level === 'error' ? '错误' : '警告' }}</span>
              </div>
              <p class="issue__message">{{ issue.message }}</p>
              <code class="issue__path">{{ issue.path }}</code>
            </li>
          </ul>
        </li>
      </ul>

      <p class="check__meta">{{ analysisText }}</p>
      <p class="check__meta">{{ coverageText }}</p>

      <button type="button" class="check__demo" @click="injectExample">
        演示：注入一处问题
      </button>
    </div>
  </el-drawer>
</template>

<script setup>
import { computed, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { applyFixes, RULES } from '../core/analyzer';
import { walk } from '../core/tree';
import { buildPublishCheck, EXTRA_RULES } from './publish-check';

const props = defineProps({
  visible: { type: Boolean, default: false },
  store: { type: Object, required: true },
  commands: { type: Object, required: true },
  selection: { type: Object, required: true },
  registry: { type: Object, required: true },
});
const emit = defineEmits(['update:visible', 'export', 'publish']);

// 依赖版本号重新检查：文档本身不是响应式的，靠 version 触发
const check = computed(() => {
  void props.store.meta.version;
  return buildPublishCheck(props.store.root, props.registry);
});

// 顶部只回答一个问题：现在能不能导出
const summary = computed(() => {
  const { errors, warnings, passed, total } = check.value.totals;
  if (errors) {
    return {
      status: 'error',
      mark: '×',
      title: '先处理错误，再导出',
      desc: `${passed}/${total} 项通过 · ${errors} 个错误 · ${warnings} 个警告`,
    };
  }
  if (warnings) {
    return {
      status: 'warning',
      mark: '!',
      title: '可以导出，但建议看一眼警告',
      desc: `${passed}/${total} 项通过 · ${warnings} 个警告`,
    };
  }
  return {
    status: 'pass',
    mark: '✓',
    title: '检查通过，可以导出',
    desc: `${total}/${total} 项通过`,
  };
});

const analysisText = computed(() => {
  const { analysis } = check.value.report;
  const refCount = Object.keys(analysis.byRef).length;
  return `静态分析：${analysis.nodes.filter((item) => item.kind === 'node').length} 个节点 · ${refCount} 条引用 · ${analysis.edges.length} 条依赖边`;
});

const coverageText = computed(
  () =>
    `覆盖 ${Object.keys(RULES).length} 条 DSL 规则与 ${Object.keys(EXTRA_RULES).length} 项内容检查`,
);

// 有问题的分组默认展开，用户折叠后保留状态
const collapsed = ref(new Set());

function isOpen(group) {
  return group.items.length > 0 && !collapsed.value.has(group.key);
}

function toggle(group) {
  if (!group.items.length) return;
  const next = new Set(collapsed.value);
  if (next.has(group.key)) next.delete(group.key);
  else next.add(group.key);
  collapsed.value = next;
}

function markOf(status) {
  if (status === 'error') return '×';
  if (status === 'warning') return '!';
  return '✓';
}

function groupMeta(group) {
  if (group.errors) return `${group.errors} 个错误`;
  if (group.warnings) return `${group.warnings} 个警告`;
  return '通过';
}

function ruleTitle(rule) {
  return RULES[rule]?.title || EXTRA_RULES[rule]?.title || rule;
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
  const result = applyFixes(props.store.root, check.value.report.issues);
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
.check {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

/* 顶部结论：能不能导出 */
.check__status {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 14px;
  border: 1px solid #e4e8ee;
  border-radius: 10px;
  background: #fafbfc;
}
.check__status.is-pass {
  border-color: #b7ebc6;
  background: #f2fbf5;
}
.check__status.is-warning {
  border-color: #f5d9a8;
  background: #fff9ef;
}
.check__status.is-error {
  border-color: #f3c0bd;
  background: #fff5f4;
}
.check__mark {
  flex-shrink: 0;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  background: #1a7f37;
  color: #fff;
  font-size: 16px;
  font-weight: 700;
  line-height: 30px;
  text-align: center;
}
.check__status.is-warning .check__mark {
  background: #b45309;
}
.check__status.is-error .check__mark {
  background: #cf1322;
}
.check__status-text h3 {
  margin: 0 0 2px;
  font-size: 14px;
  font-weight: 600;
  color: #1f2328;
}
.check__status-text p {
  margin: 0;
  font-size: 12px;
  color: #57606a;
}

.check__tip {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  color: #8c959f;
}
.check__actions {
  display: flex;
  gap: 8px;
}
/* 有错误时的发布提示 */
.check__block {
  margin: 0;
  padding: 8px 10px;
  border-radius: 6px;
  background: #fff5f4;
  color: #cf1322;
  font-size: 12px;
  line-height: 1.6;
}

/* 检查清单 */
.check__list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.group {
  overflow: hidden;
  border: 1px solid #e4e8ee;
  border-radius: 10px;
  background: #fff;
}
.group.is-warning {
  border-color: #f0ddbc;
}
.group.is-error {
  border-color: #f0c7c3;
}
.group__head {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 10px 12px;
  border: none;
  background: transparent;
  text-align: left;
  cursor: default;
}
.group__head.is-clickable {
  cursor: pointer;
}
.group__head.is-clickable:hover {
  background: #fafbfc;
}
.group__mark {
  flex-shrink: 0;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: #1a7f37;
  color: #fff;
  font-size: 12px;
  font-weight: 700;
  line-height: 20px;
  text-align: center;
}
.group.is-warning .group__mark {
  background: #b45309;
}
.group.is-error .group__mark {
  background: #cf1322;
}
.group__body {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 1px;
  min-width: 0;
}
.group__title {
  font-size: 13px;
  font-weight: 600;
  color: #1f2328;
}
.group__desc {
  font-size: 11px;
  color: #8c959f;
}
.group__meta {
  flex-shrink: 0;
  font-size: 11px;
  color: #8c959f;
}
.group.is-warning .group__meta {
  color: #b45309;
}
.group.is-error .group__meta {
  color: #cf1322;
}
.group__chevron {
  flex-shrink: 0;
  font-size: 10px;
  color: #8c959f;
  transition: transform 0.15s ease;
}
.group__chevron.is-open {
  transform: rotate(180deg);
}

/* 具体问题 */
.issues {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 8px 12px 10px;
  border-top: 1px solid #eef1f5;
  list-style: none;
}
.issue {
  padding: 8px 10px;
  border-left: 3px solid #d48806;
  border-radius: 6px;
  background: #fafbfc;
  cursor: pointer;
  transition: background 0.15s ease;
}
.issue.is-error {
  border-left-color: #cf1322;
}
.issue:hover {
  background: #f5f8ff;
}
.issue__head {
  display: flex;
  align-items: center;
  gap: 6px;
}
.issue__rule {
  font-size: 12px;
  font-weight: 600;
  color: #1f2328;
}
.issue__badge {
  padding: 0 6px;
  border-radius: 8px;
  background: #e8f5e9;
  color: #1a7f37;
  font-size: 10px;
  line-height: 16px;
}
.issue__level {
  margin-left: auto;
  font-size: 11px;
  color: #8c959f;
}
.issue.is-error .issue__level {
  color: #cf1322;
}
.issue__message {
  margin: 4px 0 3px;
  font-size: 12px;
  line-height: 1.6;
  color: #3d444d;
}
.issue__path {
  font-family: ui-monospace, 'SFMono-Regular', Consolas, monospace;
  font-size: 11px;
  color: #8c959f;
  word-break: break-all;
}

.check__meta {
  margin: 0;
  font-size: 11px;
  line-height: 1.6;
  color: #8c959f;
}
.check__demo {
  align-self: flex-start;
  padding: 0;
  border: none;
  background: transparent;
  color: #a3acb6;
  font-size: 11px;
  cursor: pointer;
}
.check__demo:hover {
  color: #57606a;
}
</style>
