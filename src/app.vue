<template>
  <div class="my-resume-app">
    <router-view></router-view>
    <!-- 跨路由的全屏过渡遮罩：首页点击行星时亮起，新页面挂载后淡出 -->
    <TransitionOverlay />
    <!-- 全局技术档案：每个演示页都能打开当前项目的实现说明 -->
    <TechNotes />
  </div>
</template>

<script setup></script>

<style lang="scss" src="@/styles/all.scss"></style>
<style lang="scss" scoped>
  .my-resume-app {
    height: 100vh;
    // 用 100% 而不是 100vw：100vw 含滚动条宽度，会在长页面上撑出横向滚动条
    width: 100%;
  }
</style>
