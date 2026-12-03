// 渲染性能统计：用于验证"改一个属性只更新一个节点"
import { reactive } from 'vue';

export const perf = reactive({
  totalRenders: 0, // 累计渲染次数
  lastBatchCount: 0, // 最近一次变更通知到的节点数
  lastBatchIds: [], // 最近一次变更的节点 id
  lastAt: 0, // 最近一次变更时间戳
  lastBatchMs: 0, // 最近一次变更从通知到渲染完成的耗时（毫秒）
  renderCounts: {}, // 每个节点的渲染次数
});

// 当前批次的起始时间，用于估算一次变更的渲染耗时（不放进响应式对象）
let batchStartedAt = 0;

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

// 记录一次节点渲染
export function recordNodeRender(id) {
  perf.totalRenders += 1;
  perf.renderCounts[id] = (perf.renderCounts[id] || 0) + 1;
  // 同一批次内持续刷新，最终保留整批渲染完成时的耗时
  if (batchStartedAt) {
    perf.lastBatchMs = Math.round((now() - batchStartedAt) * 10) / 10;
  }
}

// 记录一次变更批次（由文档仓库在通知时调用）
export function recordBatch(ids) {
  perf.lastBatchIds = [...ids];
  perf.lastBatchCount = ids.length;
  perf.lastAt = Date.now();
  batchStartedAt = now();
}

// 清零统计，便于测试与演示
export function resetPerf() {
  perf.totalRenders = 0;
  perf.lastBatchCount = 0;
  perf.lastBatchIds = [];
  perf.lastAt = 0;
  perf.lastBatchMs = 0;
  perf.renderCounts = {};
  batchStartedAt = 0;
}
