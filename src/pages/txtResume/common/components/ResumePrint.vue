<template>
  <div class="paper">
    <!-- 纸面头部：沿用原模板的结构，只把渐变换成纯色块，保证不打印背景时仍然可读 -->
    <header class="paper__head">
      <img class="paper__avatar" :src="resume.basic.avatar" :alt="resume.basic.name" />
      <div class="paper__id">
        <h1 class="paper__name">{{ resume.basic.name }}</h1>
        <p class="paper__title">{{ resume.basic.title }}</p>
        <p class="paper__summary">{{ resume.basic.tagline }}</p>
      </div>
      <ul class="paper__contacts">
        <li>{{ resume.basic.location }}</li>
        <li>{{ resume.basic.phone }}</li>
        <li>{{ resume.basic.email }}</li>
        <li v-for="link in resume.basic.links" :key="link.label">
          <a :href="link.url">{{ link.label }}</a>
        </li>
      </ul>
    </header>

    <div class="paper__body">
      <!-- 左侧栏：关于我 + 技能，沿用原模板的双栏结构 -->
      <aside class="paper__side">
        <section class="paper__section">
          <h2 class="paper__section-title">关于我</h2>
          <p class="paper__about">{{ resume.basic.tagline }}</p>
          <ul class="paper__tags">
            <li v-for="capability in resume.capabilities" :key="capability.id">
              {{ capability.name }}
            </li>
          </ul>
        </section>

        <section class="paper__section">
          <h2 class="paper__section-title">专业技能</h2>
          <div v-for="group in resume.skills" :key="group.group" class="paper__skill-group">
            <h3 class="paper__skill-group-title">{{ group.group }}</h3>
            <ul class="paper__skills">
              <li v-for="item in group.items" :key="item.name">
                <span class="paper__skill-name">{{ item.name }}</span>
                <span class="paper__skill-level">{{ item.level }} · {{ item.years }} 年</span>
              </li>
            </ul>
          </div>
        </section>

        <section class="paper__section">
          <h2 class="paper__section-title">核心指标</h2>
          <ul class="paper__metrics">
            <li v-for="metric in resume.summary" :key="metric.label">
              <b>{{ metric.value }}{{ metric.unit }}</b>
              <span>{{ metric.label }}</span>
            </li>
          </ul>
        </section>
      </aside>

      <!-- 右侧主内容：经历 → 项目 → 教育 -->
      <main class="paper__main">
        <section class="paper__section">
          <h2 class="paper__section-title">工作经历</h2>
          <article v-for="item in workItems" :key="item.id" class="paper__job">
            <div class="paper__job-head">
              <h3 class="paper__job-title">{{ item.title }}</h3>
              <span class="paper__period">{{ item.start }} — {{ item.end ?? '至今' }}</span>
            </div>
            <p class="paper__job-org">{{ item.org }} · {{ item.role }}</p>
            <ul class="paper__bullets">
              <li v-for="(bullet, index) in item.bullets" :key="index">{{ bullet.text }}</li>
            </ul>
            <ul class="paper__stack">
              <li v-for="tech in item.stack" :key="tech">{{ tech }}</li>
            </ul>
          </article>
        </section>

        <section class="paper__section">
          <h2 class="paper__section-title">项目经历</h2>
          <div class="paper__projects">
            <article v-for="item in projectItems" :key="item.id" class="paper__project">
              <div class="paper__job-head">
                <h3 class="paper__job-title">{{ item.title }}</h3>
                <span class="paper__period">{{ item.start }} — {{ item.end }}</span>
              </div>
              <p class="paper__job-org">{{ item.org }} · {{ item.role }}</p>
              <p class="paper__problem">{{ item.problem }}</p>
              <ul class="paper__bullets">
                <li v-for="result in item.results" :key="result">{{ result }}</li>
              </ul>
              <ul class="paper__stack">
                <li v-for="tech in item.stack" :key="tech">{{ tech }}</li>
              </ul>
            </article>
          </div>
        </section>

        <section class="paper__section">
          <h2 class="paper__section-title">教育背景</h2>
          <article v-for="item in eduItems" :key="item.id" class="paper__edu">
            <div class="paper__job-head">
              <h3 class="paper__job-title">{{ item.org }}</h3>
              <span class="paper__period">{{ item.start }} — {{ item.end }}</span>
            </div>
            <p class="paper__job-org">{{ item.title }}</p>
            <p class="paper__problem">{{ item.bullets[0].text }}</p>
          </article>
        </section>
      </main>
    </div>
  </div>
</template>

<script setup>
  /**
   * 纸面视图
   *
   * 与屏幕视图共用同一份数据，但样式完全独立：
   * 1. 尺寸全部用 mm / pt，直接对齐 A4，不继承屏幕的 clamp / vw；
   * 2. 不使用 Element Plus，时间线的竖线与圆点由伪元素绘制，翻页时可控制；
   * 3. 渐变换成纯色块，去掉阴影，技能百分比换成文字等级。
   */
  import { resume, workTimeline, timelineDesc } from '../data/resume';

  const workItems = [...workTimeline].reverse();

  const projectItems = timelineDesc.filter((item) => item.type === 'project');

  const eduItems = timelineDesc.filter((item) => item.type === 'edu');
</script>

<style scoped lang="scss">
  @page {
    size: A4;
    margin: 12mm;
  }

  .paper {
    width: 210mm;
    min-height: 297mm;
    margin: 0 auto;
    padding: 12mm;
    background: #fff;
    color: #23262f;
    font-family: 'PingFang SC', 'Noto Sans SC', 'Microsoft YaHei', sans-serif;
    line-height: 1.65;
    // 强制打印背景色，否则头部色块会被浏览器默认丢掉
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }

  /* ---------- 头部 ---------- */
  .paper__head {
    display: flex;
    align-items: center;
    gap: 6mm;
    margin: -12mm -12mm 6mm;
    padding: 8mm 12mm;
    background: #4c5bd4;
    color: #fff;
  }

  .paper__avatar {
    flex: none;
    width: 20mm;
    height: 20mm;
    object-fit: cover;
    border-radius: 50%;
    border: 0.6mm solid rgba(255, 255, 255, 0.5);
  }

  .paper__id {
    flex: 1;
    min-width: 0;
  }

  .paper__name {
    font-size: 22pt;
    font-weight: 700;
    line-height: 1.15;
    letter-spacing: 0.02em;
  }

  .paper__title {
    margin-top: 1mm;
    font-size: 10pt;
    opacity: 0.9;
  }

  .paper__summary {
    margin-top: 1.5mm;
    font-size: 8.5pt;
    opacity: 0.82;
  }

  .paper__contacts {
    flex: none;
    display: flex;
    flex-direction: column;
    gap: 1mm;
    font-size: 8pt;
    text-align: right;
    opacity: 0.92;

    a {
      color: inherit;
      text-decoration: none;
    }
  }

  /* ---------- 双栏主体 ---------- */
  .paper__body {
    display: grid;
    grid-template-columns: 56mm minmax(0, 1fr);
    gap: 7mm;
    align-items: start;
  }

  .paper__section {
    margin-bottom: 6mm;
  }

  .paper__section-title {
    padding-bottom: 1.5mm;
    margin-bottom: 3mm;
    border-bottom: 0.4mm solid #4c5bd4;
    font-size: 10pt;
    font-weight: 700;
    color: #333a4d;
    break-after: avoid;
    page-break-after: avoid;
  }

  /* ---------- 左侧栏 ---------- */
  .paper__about {
    font-size: 8.5pt;
    color: #4a5060;
  }

  .paper__tags {
    display: flex;
    flex-wrap: wrap;
    gap: 1.5mm;
    margin-top: 2.5mm;

    li {
      padding: 0.8mm 2mm;
      background: #eef1ff;
      color: #3d4ba8;
      font-size: 7.5pt;
      border-radius: 1mm;
    }
  }

  .paper__skill-group {
    margin-bottom: 3mm;
  }

  .paper__skill-group-title {
    margin-bottom: 1.5mm;
    font-size: 8pt;
    font-weight: 600;
    color: #7b8297;
    letter-spacing: 0.08em;
  }

  .paper__skills li {
    display: flex;
    justify-content: space-between;
    gap: 2mm;
    padding: 0.6mm 0;
    font-size: 8.5pt;
  }

  .paper__skill-name {
    color: #3a4050;
  }

  .paper__skill-level {
    flex: none;
    color: #7b8297;
    font-size: 7.5pt;
  }

  .paper__metrics li {
    display: flex;
    align-items: baseline;
    gap: 2mm;
    padding: 1mm 0;
    border-bottom: 0.2mm dashed #dfe2ec;

    b {
      font-size: 12pt;
      color: #4c5bd4;
    }

    span {
      font-size: 8pt;
      color: #6a7082;
    }
  }

  /* ---------- 右侧主内容 ---------- */
  .paper__job,
  .paper__project,
  .paper__edu {
    padding-left: 4mm;
    margin-bottom: 4mm;
    border-left: 0.4mm solid #dfe2ec;
    break-inside: avoid;
    page-break-inside: avoid;
  }

  .paper__job-head {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 3mm;
  }

  .paper__job-title {
    font-size: 9.5pt;
    font-weight: 600;
    color: #23262f;
  }

  .paper__period {
    flex: none;
    font-size: 8pt;
    color: #7b8297;
  }

  .paper__job-org {
    margin-top: 0.6mm;
    font-size: 8.5pt;
    color: #4c5bd4;
  }

  .paper__bullets {
    margin-top: 1.5mm;

    li {
      position: relative;
      padding-left: 3.5mm;
      margin-bottom: 0.8mm;
      font-size: 8.5pt;
      color: #3f4555;

      &::before {
        content: '';
        position: absolute;
        left: 0;
        top: 1.6mm;
        width: 1.4mm;
        height: 1.4mm;
        background: #a9b0c4;
        border-radius: 50%;
      }
    }
  }

  .paper__stack {
    display: flex;
    flex-wrap: wrap;
    gap: 1.5mm;
    margin-top: 1.5mm;

    li {
      padding: 0.5mm 1.6mm;
      border: 0.2mm solid #dfe2ec;
      color: #6a7082;
      font-size: 7.5pt;
    }
  }

  .paper__projects {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 4mm 5mm;
  }

  .paper__problem {
    margin-top: 1mm;
    font-size: 8.5pt;
    color: #4a5060;
  }

  /* 打印时把链接地址补在文字后面，纸上也能看到来源 */
  @media print {
    .paper {
      width: auto;
      min-height: 0;
      margin: 0;
      padding: 0;
    }

    .paper__contacts a::after {
      content: ' (' attr(href) ')';
      font-size: 6.5pt;
      word-break: break-all;
    }
  }
</style>
