<route>
  {
    alias: '/',
  }
</route>

<template>
  <div class="resume-page">
    <!-- 屏幕视图：3D 编辑式作品集页 -->
    <div class="screen-view">
      <HeroIntro />
      <AnchorNav :sections="sections" />
      <TimelineStage />
      <ProjectDeck />
      <CapabilityRail />
      <SkillEducation />

      <footer class="page-foot">
        <div class="page-foot__inner">
          <span>{{ resume.basic.name }} · {{ resume.basic.title }}</span>
          <span class="page-foot__meta">
            最后更新 {{ resume.meta.updatedAt }} · 内容与纸面视图同源
          </span>
        </div>
      </footer>
    </div>

    <!-- 纸面视图：屏幕态不参与布局，打印时接管整页 -->
    <div class="print-view">
      <ResumePrint />
    </div>
  </div>
</template>

<script setup name="txtResume">
  import HeroIntro from './common/components/HeroIntro.vue';
  import AnchorNav from './common/components/AnchorNav.vue';
  import TimelineStage from './common/components/TimelineStage.vue';
  import ProjectDeck from './common/components/ProjectDeck.vue';
  import CapabilityRail from './common/components/CapabilityRail.vue';
  import SkillEducation from './common/components/SkillEducation.vue';
  import ResumePrint from './common/components/ResumePrint.vue';
  import { resume } from './common/data/resume';

  // 章节锚点：编号与锚点导航、章节标题保持一致
  const sections = [
    { id: 'timeline', num: '01', label: '工作经历' },
    { id: 'projects', num: '02', label: '项目' },
    { id: 'capabilities', num: '03', label: '能力' },
    { id: 'skills', num: '04', label: '技能与教育' },
  ];
</script>

<style lang="scss">
  // 设计 token 与 reveal 基础样式挂在页面根节点上，子组件通过 var() 继承
  @use './common/styles/tokens.scss';
</style>

<style scoped lang="scss">
  .resume-page {
    width: 100%;
    // 用 clip 而不是 hidden：hidden 会把 overflow-y 算成 auto，页面自己变成滚动容器，
    // 内层的 sticky（章节导航、时间轴舞台）就会全部失效
    overflow-x: clip;
  }

  .page-foot {
    margin-top: var(--rp-9);
    border-top: 1px solid var(--rp-line);
  }

  .page-foot__inner {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: var(--rp-4);
    max-width: var(--rp-content);
    margin: 0 auto;
    padding: var(--rp-5);
    font-size: var(--rp-fs-meta);
    color: var(--rp-text-3);
  }

  .page-foot__meta {
    font-family: var(--rp-font-mono);
    font-size: var(--rp-fs-tag);
    letter-spacing: 0.04em;
  }

  // 屏幕态隐藏纸面视图；它仍留在 DOM 里，打印时浏览器直接接管
  .print-view {
    display: none;
  }

  @media print {
    .resume-page {
      background: #fff;
      min-height: 0;
      // overflow-x: hidden 会让另一轴变成可滚动容器，打印时可能把内容裁成一页
      overflow: visible;
    }

    .screen-view {
      display: none;
    }

    .print-view {
      display: block;
    }
  }

  @media (max-width: 720px) {
    .page-foot__inner {
      flex-direction: column;
      gap: var(--rp-1);
    }
  }
</style>
