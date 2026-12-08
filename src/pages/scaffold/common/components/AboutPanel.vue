<template>
  <div class="about-panel">
    <p class="about-panel__lead">
      这不是一张“技能清单”，而是一套把选择推导成工程结构的规则系统。下面说明它在证明什么，以及刻意没有做什么。
    </p>

    <section>
      <h4>这个页面在证明什么</h4>
      <ul>
        <li>
          <b>工程建模</b>
          <span>把脚手架抽象成「选项 → 规则 → 产物」三层，规则注册表驱动，界面不硬编码任何组合。</span>
        </li>
        <li>
          <b>组合约束</b>
          <span>选项之间存在 requires 与互斥关系，切换框架会自动替换专属选项，Monorepo 会约束包管理器。</span>
        </li>
        <li>
          <b>配置合成</b>
          <span>入口、vite.config、package.json 由多个选项贡献片段后统一装配，而不是某个选项整文件覆盖。</span>
        </li>
        <li>
          <b>质量自检</b>
          <span>生成后检查依赖闭合、相对引用、入口装配与结构矛盾，报告分错误、警告、提示三级。</span>
        </li>
        <li>
          <b>变更追踪</b>
          <span>每次切换保存上一版快照，输出文件级增删改与行级 diff，树上标记 A / M / D。</span>
        </li>
        <li>
          <b>产物可导出</b>
          <span>ZIP 由自实现的写入器生成，不引入打包库，下载内容与页面展示逐文件一致。</span>
        </li>
      </ul>
    </section>

    <section>
      <h4>关键取舍</h4>
      <ul>
        <li>
          <b>为什么做规则溯源</b>
          <span>每个文件都能回答“我为什么存在”，而不是结果对了但过程不可解释。</span>
        </li>
        <li>
          <b>为什么用片段装配</b>
          <span>一个入口会被路由、状态、UI、样式同时修改，整文件覆盖必然丢配置。</span>
        </li>
        <li>
          <b>为什么做自检</b>
          <span>生成器的可信度来自“能发现自己错了”，而不是界面上写了多少依赖。</span>
        </li>
        <li>
          <b>为什么零新增依赖</b>
          <span>代码着色、行级 diff、树渲染全部自实现，避免为了一个页面引入整套工具链。</span>
        </li>
      </ul>
    </section>

    <section>
      <h4>边界</h4>
      <ul>
        <li>
          <b>演示而非落盘</b>
          <span>全部在浏览器内存中计算，不写磁盘、不安装依赖；下载 ZIP、复制与分享都由使用者手动触发，压缩包不含锁文件。</span>
        </li>
        <li>
          <b>覆盖范围</b>
          <span>当前覆盖 SPA 主线，未包含 SSR、微前端与组件库模式；规则库对齐 create-vue / create-vite 的目录约定。</span>
        </li>
        <li>
          <b>版本目录</b>
          <span>依赖版本取自内置目录，快照日期 {{ project.catalogUpdatedAt }}，不代表实时最新版本。</span>
        </li>
      </ul>
    </section>

    <section class="about-panel__stats">
      <div>
        <b>{{ groupCount }}</b>
        <span>配置分组</span>
      </div>
      <div>
        <b>{{ optionCount }}</b>
        <span>可选项</span>
      </div>
      <div>
        <b>{{ ruleCount }}</b>
        <span>生成规则</span>
      </div>
      <div>
        <b>{{ activeRuleCount }}</b>
        <span>当前启用规则</span>
      </div>
    </section>
  </div>
</template>

<script setup>
  import { computed } from 'vue';
  import { OPTION_GROUPS, OPTIONS } from '../core/options.js';

  const props = defineProps({
    project: { type: Object, required: true },
  });

  const groupCount = computed(() => OPTION_GROUPS.length);
  const optionCount = computed(() => OPTIONS.length);
  const ruleCount = computed(() => props.project.ruleLog.length);
  const activeRuleCount = computed(() => props.project.ruleLog.filter((item) => item.active).length);
</script>

<style scoped>
  .about-panel {
    color: var(--sc-muted);
    font-size: 12.5px;
    line-height: 1.75;
  }

  .about-panel__lead {
    margin: 0 0 18px;
    padding: 12px 14px;
    border-left: 2px solid var(--sc-accent);
    background: rgba(62, 224, 197, 0.06);
    color: var(--sc-text);
  }

  .about-panel section {
    margin-bottom: 20px;
  }

  .about-panel h4 {
    margin: 0 0 8px;
    color: var(--sc-text);
    font-size: 12px;
    letter-spacing: 0.08em;
  }

  .about-panel ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .about-panel li {
    display: flex;
    gap: 10px;
    padding: 6px 0;
    border-bottom: 1px dashed rgba(110, 168, 254, 0.1);
  }

  .about-panel li b {
    flex: 0 0 96px;
    color: var(--sc-accent-2);
    font-weight: 500;
  }

  .about-panel__stats {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 8px;
    margin-top: 8px;
  }

  .about-panel__stats div {
    padding: 10px;
    border: 1px solid var(--sc-line);
    border-radius: 8px;
    text-align: center;
  }

  .about-panel__stats b {
    display: block;
    color: var(--sc-accent);
    font-family: var(--sc-mono);
    font-size: 18px;
  }

  .about-panel__stats span {
    color: var(--sc-faint);
    font-size: 10px;
  }
</style>
