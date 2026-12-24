<template>
  <div class="landing">
    <header class="landing__nav">
      <span class="landing__logo">低代码工作台</span>
      <el-button size="small" type="primary" @click="enter('')">进入编辑器</el-button>
    </header>

    <section class="landing__hero">
      <h1>选一个模板，改几处，带走一个可运行的页面</h1>
      <p>组件、状态、事件与导出来自同一份文档：编辑时所见，导出后即可运行。
        数据源向导、表单提交、多页面与弹层动线，也都能在画布上直接配出来。</p>
      <div class="landing__actions">
        <el-button type="primary" @click="enter('templates')">从模板开始</el-button>
        <el-button @click="enter('')">空白画布</el-button>
        <el-button text @click="openPreview">看示例页</el-button>
      </div>
    </section>

    <section class="landing__cards">
      <article v-for="card in cards" :key="card.key" class="card">
        <h3>{{ card.title }}</h3>
        <p>{{ card.desc }}</p>
        <!-- 只有两项提供「试一下」，其余直接进入编辑器 -->
        <el-button
          size="small"
          text
          type="primary"
          class="card__action"
          @click="enter(card.try || '')"
        >
          {{ card.try ? '试一下' : '进入编辑器' }}
        </el-button>
      </article>
    </section>
  </div>
</template>

<script setup>
const emit = defineEmits(['enter']);

// 能力卡片：try 为进入编辑器后要演示的能力，其余直接进入编辑器
const cards = [
  {
    key: 'single',
    title: '单节点更新',
    desc: '改一个属性只重渲染对应的节点，性能面板能看到更新粒度。',
    try: 'single-node',
  },
  {
    key: 'export',
    title: '零依赖导出',
    desc: '导出单个 HTML 文件，运行时全部内联，不依赖任何 CDN。',
    try: 'export',
  },
  {
    key: 'events',
    title: '事件与消息',
    desc: '按钮动作、页面状态、容器作用域消息都写在同一份文档里。',
  },
  {
    key: 'data',
    title: '数据源向导',
    desc: '粘贴一段示例响应就推断出可引用字段，点一下插进文本；查询参数、请求头与「试请求」都在面板里。',
  },
  {
    key: 'form',
    title: '表单闭环',
    desc: '必填、长度、正则校验与提交中/成功/失败状态内置，填个接口地址就能直接提交。',
  },
  {
    key: 'pages',
    title: '多页面、弹层与切页',
    desc: '多页容器承载流程，「切换页面」串起提交与结果页；弹层的打开与关闭同样是 setProps 动作。',
  },
];

// 带意图进入编辑器，空字符串表示普通进入
function enter(intent) {
  emit('enter', intent);
}

// 示例页在编辑器中保存过文档后即可直接预览
function openPreview() {
  window.open('/lowcodePreview', '_blank');
}
</script>

<style scoped>
.landing {
  min-height: 100vh;
  padding: 0 24px 64px;
  background: #f7f9fc;
  color: #1f2328;
  font-family: 'PingFang SC', 'Microsoft YaHei', system-ui, sans-serif;
}
.landing__nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  max-width: 1040px;
  margin: 0 auto;
  padding: 18px 0;
}
.landing__logo {
  font-size: 15px;
  font-weight: 600;
  letter-spacing: 0.02em;
}
.landing__hero {
  max-width: 1040px;
  margin: 0 auto;
  padding: 72px 0 56px;
}
.landing__hero h1 {
  max-width: 720px;
  margin: 0 0 16px;
  font-size: 38px;
  line-height: 1.25;
  font-weight: 700;
}
.landing__hero p {
  max-width: 620px;
  margin: 0 0 28px;
  font-size: 15px;
  line-height: 1.8;
  color: #57606a;
}
.landing__actions {
  display: flex;
  gap: 12px;
}
.landing__cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 16px;
  max-width: 1040px;
  margin: 0 auto;
}
.card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 22px;
  border: 1px solid #e4e8ee;
  border-radius: 12px;
  background: #fff;
}
.card h3 {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
}
.card p {
  flex: 1;
  margin: 0;
  font-size: 13px;
  line-height: 1.7;
  color: #57606a;
}
.card__action {
  align-self: flex-start;
  padding-left: 0;
}
</style>
