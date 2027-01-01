<route>
  {
    alias: '/',
  }
</route>

<template>
  <div class="resume-page">
    <!-- 屏幕视图：全屏 3D 简历世界 -->
    <div class="screen-view">
      <ResumeWorld />
    </div>

    <!-- 纸面视图：屏幕态不参与布局，打印时接管整页 -->
    <div class="print-view">
      <ResumePrint />
    </div>
  </div>
</template>

<script setup name="txtResume">
  import ResumeWorld from './common/components/ResumeWorld.vue';
  import ResumePrint from './common/components/ResumePrint.vue';
</script>

<style scoped lang="scss">
  .resume-page {
    position: relative;
    width: 100%;
    // 最小 1080P 限制：低于 1920×1080 不重排、不缩放
    min-width: 1920px;
    height: 100vh;
    min-height: 1080px;
    overflow: hidden;
    background: #1d2430;
  }

  .screen-view {
    width: 100%;
    height: 100%;
  }

  // 屏幕态隐藏纸面视图；它仍留在 DOM 里，打印时浏览器直接接管
  .print-view {
    display: none;
  }

  @media print {
    .resume-page {
      width: auto;
      min-width: 0;
      height: auto;
      min-height: 0;
      overflow: visible;
      background: #fff;
    }

    .screen-view {
      display: none;
    }

    .print-view {
      display: block;
    }
  }
</style>
