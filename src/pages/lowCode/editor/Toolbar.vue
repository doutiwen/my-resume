<template>
  <header class="toolbar">
    <div class="toolbar__lead">
      <slot name="back" />
      <span class="toolbar__brand">低代码工作台</span>
    </div>

    <div class="toolbar__group">
      <el-button
        size="small"
        data-tour="undo"
        :disabled="history.meta.undoCount === 0"
        @click="history.undo()"
      >
        撤销
      </el-button>
      <el-button size="small" :disabled="history.meta.redoCount === 0" @click="history.redo()">
        重做
      </el-button>
    </div>

    <div class="toolbar__group">
      <el-button
        size="small"
        :type="mode === 'edit' ? 'primary' : 'default'"
        @click="emit('update:mode', 'edit')"
      >
        编辑
      </el-button>
      <el-button
        size="small"
        :type="mode === 'preview' ? 'primary' : 'default'"
        @click="emit('update:mode', 'preview')"
      >
        预览
      </el-button>
    </div>

    <div class="toolbar__stats">
      最近更新 <b>{{ perf.lastBatchCount }}</b> 个节点 · 累计渲染
      <b>{{ perf.totalRenders }}</b> 次
    </div>

    <div class="toolbar__extra">
      <slot />
    </div>
  </header>
</template>

<script setup>
defineProps({
  history: { type: Object, required: true },
  perf: { type: Object, required: true },
  mode: { type: String, default: 'edit' },
});
const emit = defineEmits(['update:mode']);
</script>

<style scoped>
.toolbar {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 10px 16px;
  background: #fff;
  border-bottom: 1px solid #e4e8ee;
}
.toolbar__lead {
  display: flex;
  align-items: center;
  gap: 4px;
}
.toolbar__brand {
  font-weight: 600;
  font-size: 15px;
}
.toolbar__group {
  display: flex;
  gap: 4px;
}
.toolbar__stats {
  flex: 1;
  font-size: 12px;
  color: #57606a;
}
.toolbar__stats b {
  color: #1677ff;
}
.toolbar__extra {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 8px;
}
</style>
