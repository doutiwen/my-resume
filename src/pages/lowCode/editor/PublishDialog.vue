<template>
  <el-dialog
    :model-value="visible"
    title="发布页面"
    width="600px"
    @update:model-value="emit('update:visible', $event)"
  >
    <div class="publish">
      <!-- 第一段：检查结论，发布前必须先过这一关 -->
      <div class="publish__status" :class="`is-${statusKind}`">
        <span class="publish__mark">{{ statusMark }}</span>
        <div class="publish__status-text">
          <h3>{{ statusTitle }}</h3>
          <p>{{ statusDesc }}</p>
        </div>
      </div>

      <!-- 第二段：在线交付，整份文档编码在链接里 -->
      <section class="publish__block">
        <h4>在线链接</h4>
        <p class="publish__tip">站点在线时，任何设备打开这条链接都会渲染出当前页面。</p>
        <textarea
          class="publish__url"
          :value="url"
          readonly
          rows="5"
          @focus="$event.target.select()"
        />
        <p v-if="tooLong" class="publish__warn">
          页面内容较多，链接偏长；如果被聊天工具截断，改用下面的离线 HTML。
        </p>
        <div class="publish__actions">
          <el-button size="small" type="primary" @click="copy">复制链接</el-button>
          <a class="publish__link" :href="url" target="_blank" rel="noopener">打开验证</a>
        </div>
      </section>

      <!-- 第三段：离线交付，不依赖站点是否在线 -->
      <section class="publish__block">
        <h4>离线 HTML</h4>
        <p class="publish__tip">
          单个文件、零外部依赖，双击即可运行；状态、数据源与消息都能照常工作。
        </p>
        <div class="publish__actions">
          <el-button size="small" @click="emit('download')">下载 HTML</el-button>
          <a v-if="htmlUrl" class="publish__link" :href="htmlUrl" target="_blank" rel="noopener">
            本地打开验证
          </a>
        </div>
      </section>
    </div>
  </el-dialog>
</template>

<script setup>
import { computed } from 'vue';
import { ElMessage } from 'element-plus';
import { copyText } from './share';

const props = defineProps({
  visible: { type: Boolean, default: false },
  // 在线链接与超长提示
  url: { type: String, default: '' },
  tooLong: { type: Boolean, default: false },
  // 发布检查汇总：{ errors, warnings, passed, total }
  totals: { type: Object, default: null },
  // 离线包的 Blob 地址，用于本地打开验证
  htmlUrl: { type: String, default: '' },
});
const emit = defineEmits(['update:visible', 'download']);

// 检查结论：发布入口本身会拦错误，这里主要交代警告数量
const statusKind = computed(() => (props.totals?.warnings ? 'warning' : 'pass'));
const statusMark = computed(() => (statusKind.value === 'warning' ? '!' : '✓'));
const statusTitle = computed(() =>
  statusKind.value === 'warning' ? '检查通过，有少量警告' : '发布检查全部通过',
);
const statusDesc = computed(() => {
  const totals = props.totals;
  if (!totals) return '';
  const base = `${totals.passed}/${totals.total} 项通过`;
  return totals.warnings ? `${base} · ${totals.warnings} 个警告` : base;
});

async function copy() {
  try {
    if (await copyText(props.url)) {
      ElMessage.success('发布链接已复制');
      return;
    }
  } catch {
    // 剪贴板不可用时提示手动复制
  }
  ElMessage.warning('复制失败，请手动选中链接复制');
}
</script>

<style scoped>
.publish {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

/* 检查结论 */
.publish__status {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 12px;
  border: 1px solid #b7ebc6;
  border-radius: 10px;
  background: #f2fbf5;
}
.publish__status.is-warning {
  border-color: #f5d9a8;
  background: #fff9ef;
}
.publish__mark {
  flex-shrink: 0;
  width: 26px;
  height: 26px;
  border-radius: 50%;
  background: #1a7f37;
  color: #fff;
  font-size: 14px;
  font-weight: 700;
  line-height: 26px;
  text-align: center;
}
.publish__status.is-warning .publish__mark {
  background: #b45309;
}
.publish__status-text h3 {
  margin: 0 0 2px;
  font-size: 14px;
  font-weight: 600;
  color: #1f2328;
}
.publish__status-text p {
  margin: 0;
  font-size: 12px;
  color: #57606a;
}

.publish__block {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-top: 12px;
  border-top: 1px solid #eef1f5;
}
.publish__block h4 {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  color: #1f2328;
}
.publish__tip {
  margin: 0;
  font-size: 12px;
  line-height: 1.6;
  color: #57606a;
}
.publish__url {
  width: 100%;
  box-sizing: border-box;
  padding: 10px;
  border: 1px solid #d0d7de;
  border-radius: 8px;
  background: #fafbfc;
  color: #1f2328;
  font: 12px/1.6 ui-monospace, Consolas, monospace;
  resize: none;
}
.publish__warn {
  margin: 0;
  padding: 8px 10px;
  border-radius: 6px;
  background: #fff9ef;
  color: #b45309;
  font-size: 12px;
  line-height: 1.6;
}
.publish__actions {
  display: flex;
  align-items: center;
  gap: 12px;
}
.publish__link {
  font-size: 13px;
  color: #1677ff;
  text-decoration: none;
}
.publish__link:hover {
  text-decoration: underline;
}
</style>
