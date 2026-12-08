<route>
  {
    path: '/resume/print',
  }
</route>

<template>
  <div class="print-page">
    <!-- 屏幕上的工具栏：打印时隐藏，不进入纸面 -->
    <div class="print-page__bar">
      <RouterLink class="print-page__back" to="/txtResume">← 返回屏幕版</RouterLink>
      <span class="print-page__tip">本页即纸面视图，预览效果与打印一致</span>
      <button class="print-page__btn" type="button" @click="printPage">打印 / 导出 PDF</button>
    </div>

    <ResumePrint />
  </div>
</template>

<script setup name="txtResumePrint">
  import ResumePrint from '../common/components/ResumePrint.vue';

  const printPage = async () => {
    // 等字体就绪再打印，避免首行用回退字体导致分页位置偏移
    if (document.fonts?.ready) await document.fonts.ready;
    window.print();
  };
</script>

<style scoped lang="scss">
  .print-page {
    min-height: 100vh;
    padding: var(--rp-7, 48px) 0;
    background: #8b8f9a;
    // 窄屏下让预览区自己横向滚动，不要撑破整页
    overflow-x: auto;
  }

  .print-page__bar {
    position: sticky;
    top: 0;
    z-index: 2;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 16px;
    width: 100%;
    max-width: 210mm;
    margin: 0 auto 16px;
    padding: 8px 12px;
    background: #8b8f9a;
    color: #fff;
    font-size: 13px;
  }

  .print-page__back {
    color: #fff;
    text-decoration: none;
    border-bottom: 1px solid rgba(255, 255, 255, 0.5);
  }

  .print-page__tip {
    opacity: 0.75;
  }

  .print-page__btn {
    margin-left: auto;
    padding: 6px 16px;
    border: 1px solid #fff;
    background: transparent;
    color: #fff;
    font-size: 13px;
    cursor: pointer;
  }

  // 纸面自带阴影，与工具栏区分开
  .print-page :deep(.paper) {
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.28);
  }

  @media print {
    .print-page {
      padding: 0;
      background: none;
    }

    .print-page__bar {
      display: none;
    }

    .print-page :deep(.paper) {
      box-shadow: none;
    }
  }

  // 窄屏预览时缩小纸面，避免只能看到 A4 的左半边；只作用于屏幕，不影响打印
  @media screen and (max-width: 860px) {
    .print-page :deep(.paper) {
      zoom: 0.62;
    }
  }
</style>
