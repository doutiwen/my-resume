<template>
  <div class="scaffold-page">
    <PresetLanding
      v-if="stage === 'landing'"
      :presets="presetCards"
      :minimal-preview="minimalPreview"
      :minimal-stats="minimalStats"
      @select="enterStudio"
      @about="openDrawer('about')"
    />

    <template v-else>
      <header class="sc-header">
        <div class="sc-header__brand">
          <button class="sc-header__back" title="返回预设" @click="backToLanding">←</button>
          <div>
            <h1>脚手架配置台</h1>
            <p>{{ presetName }} · {{ project.displayName }}</p>
          </div>
        </div>

        <div class="sc-header__meta">
          <span class="sc-chip sc-chip--accent">{{ selections.framework === 'vue' ? 'Vue 3' : 'React 18' }}</span>
          <span class="sc-chip">{{ selections.language === 'ts' ? 'TypeScript' : 'JavaScript' }}</span>
          <span class="sc-chip">{{ selections.bundler === 'vite' ? 'Vite' : 'Webpack 5' }}</span>
          <span class="sc-chip">{{ selections.packageManager }}</span>
          <button class="sc-btn" @click="openDrawer('about')">关于本页</button>
        </div>
      </header>

      <main class="sc-main">
        <aside class="sc-col sc-col--left">
          <OptionPanel
            :selections="selections"
            :adjustments="project.adjustments"
            @change="onChange"
            @open-checks="openDrawer('checks')"
          />
        </aside>

        <section class="sc-col sc-col--center">
          <div class="sc-tabs">
            <button
              v-for="tab in tabs"
              :key="tab.id"
              :class="{ 'is-active': activeTab === tab.id }"
              @click="activeTab = tab.id"
            >
              {{ tab.label }}
              <em v-if="tab.badge">{{ tab.badge }}</em>
            </button>
            <span class="sc-tabs__hint">
              {{ activeTab === 'tree' ? '点击文件查看用途与规则链' : activeTab === 'docs' ? '按目录读生成结果' : '切换选项后看差异' }}
            </span>
          </div>
          <div class="sc-center__body">
            <FileTree
              v-if="activeTab === 'tree'"
              :tree="project.tree"
              :status-map="diff.statusMap"
              :selected-path="selectedPath"
              :diff-summary="hasDiff ? diff.summary : null"
              @select="selectNode"
            />
            <DocView
              v-else-if="activeTab === 'docs'"
              :tree="project.tree"
              :dirs="project.dirs"
              @select="selectNode"
            />
            <DiffView v-else :diff="diff" @select="selectNode" />
          </div>
        </section>

        <aside class="sc-col sc-col--right">
          <NodeDetail
            :node="selectedNode"
            :project="project"
            :status="selectedStatus"
            @select="selectNode"
            @open-rules="openDrawer('rules')"
          />
        </aside>
      </main>

      <SummaryBar
        :project="project"
        :diff="hasDiff ? diff : null"
        :preset-name="presetName"
        :downloading="downloading"
        @open-checks="openDrawer('checks')"
        @open-rules="openDrawer('rules')"
        @copy="copyCommand"
        @share="shareLink"
        @download="downloadZip"
        @back="backToLanding"
      />
    </template>

    <DrawerPanel
      :open="drawer === 'about'"
      title="关于本页"
      subtitle="这套工具在证明什么、刻意没有做什么"
      @close="drawer = null"
    >
      <AboutPanel v-if="project" :project="project" />
    </DrawerPanel>

    <DrawerPanel
      :open="drawer === 'rules'"
      title="规则注册表"
      :subtitle="`${project ? project.ruleLog.filter((item) => item.active).length : 0} 条启用，点击查看未启用原因`"
      @close="drawer = null"
    >
      <RuleList v-if="project" :rules="project.ruleLog" />
    </DrawerPanel>

    <DrawerPanel
      :open="drawer === 'checks'"
      title="一致性体检"
      :subtitle="project ? `错误 ${project.errorCount} · 警告 ${project.warnCount} · 提示 ${project.infoCount}` : ''"
      @close="drawer = null"
    >
      <CheckList v-if="project" :checks="project.checks" @select-path="selectFromCheck" />
    </DrawerPanel>

    <Transition name="toast">
      <div v-if="toast" class="sc-toast">{{ toast }}</div>
    </Transition>
  </div>
</template>

<script setup name="scaffold">
  import { computed, onMounted, ref } from 'vue';
  import PresetLanding from './common/components/PresetLanding.vue';
  import OptionPanel from './common/components/OptionPanel.vue';
  import FileTree from './common/components/FileTree.vue';
  import DocView from './common/components/DocView.vue';
  import DiffView from './common/components/DiffView.vue';
  import NodeDetail from './common/components/NodeDetail.vue';
  import SummaryBar from './common/components/SummaryBar.vue';
  import DrawerPanel from './common/components/DrawerPanel.vue';
  import AboutPanel from './common/components/AboutPanel.vue';
  import RuleList from './common/components/RuleList.vue';
  import CheckList from './common/components/CheckList.vue';
  import { composeProject, resolveSelections, diffProjects, findNode } from './common/core/index.js';
  import { PRESETS, MINIMAL_SELECTIONS, getPreset } from './common/presets.js';
  import { readSelectionsFromLocation, writeSelectionsToLocation } from './common/utils/format.js';
  import './common/theme.css';

  // 阶段：先从预设落地页开始，进入后是三栏配置台
  const stage = ref('landing');
  const activeTab = ref('tree');
  const drawer = ref(null);
  const toast = ref('');
  const downloading = ref(false);
  let toastTimer = null;

  const initial = resolveSelections(MINIMAL_SELECTIONS).selections;
  const selections = ref(initial);
  const project = ref(composeProject(initial));
  const previous = ref(project.value);
  const diff = ref(diffProjects(project.value, project.value));
  const presetId = ref(null);
  const selectedPath = ref(project.value.ctx.entryPath);

  const hasDiff = computed(() => {
    const summary = diff.value.summary;
    return summary.added + summary.modified + summary.removed > 0;
  });

  const changedCount = computed(() => {
    const summary = diff.value.summary;
    return summary.added + summary.modified + summary.removed;
  });

  const tabs = computed(() => [
    { id: 'tree', label: '目录树', badge: '' },
    { id: 'docs', label: '说明', badge: '' },
    { id: 'diff', label: '变更', badge: changedCount.value ? String(changedCount.value) : '' },
  ]);

  const presetName = computed(() => {
    if (presetId.value === 'minimal') return '从零开始';
    const preset = getPreset(presetId.value);
    return preset ? preset.name : '自定义配置';
  });

  const selectedNode = computed(() => findNode(project.value.tree, selectedPath.value));
  const selectedStatus = computed(() => diff.value.statusMap[selectedPath.value] || '');

  // 核心入口：所有配置变化都走这里，保证快照、diff、选中项同步更新
  function applySelections(raw, options = {}) {
    const resolved = resolveSelections(raw).selections;
    const next = composeProject(resolved);

    previous.value = options.resetDiff ? next : project.value;
    selections.value = resolved;
    project.value = next;
    diff.value = diffProjects(previous.value, next);

    if (!findNode(next.tree, selectedPath.value)) {
      selectedPath.value = next.ctx.entryPath;
    }
    if (options.preset !== undefined) {
      presetId.value = options.preset;
    }
    syncUrl();
  }

  function enterStudio(id) {
    if (id === 'minimal') {
      applySelections(MINIMAL_SELECTIONS, { resetDiff: true, preset: 'minimal' });
    } else {
      const preset = getPreset(id);
      if (!preset) return;
      applySelections(preset.selections, { resetDiff: true, preset: id });
    }
    stage.value = 'studio';
    activeTab.value = 'tree';
    drawer.value = null;
  }

  function onChange({ optionId, valueId }) {
    applySelections({ ...selections.value, [optionId]: valueId }, { preset: null });
  }

  function backToLanding() {
    stage.value = 'landing';
    drawer.value = null;
  }

  function openDrawer(name) {
    drawer.value = name;
  }

  function selectNode(path) {
    selectedPath.value = path;
  }

  function selectFromCheck(path) {
    selectedPath.value = path;
    activeTab.value = 'tree';
    drawer.value = null;
  }

  // 预设卡片需要展示真实文件数与缩略目录，因此进入页面前先各合成一次
  const presetCards = PRESETS.map((preset) => {
    const composed = composeProject(preset.selections);
    return {
      ...preset,
      files: composed.stats.files,
      dirs: composed.stats.dirs,
      deps: composed.stats.deps + composed.stats.devDeps,
      errors: composed.errorCount,
      preview: previewPaths(composed.tree, 7),
    };
  });

  const minimalComposed = composeProject(MINIMAL_SELECTIONS);
  const minimalPreview = previewPaths(minimalComposed.tree, 7);
  const minimalStats = {
    files: minimalComposed.stats.files,
    dirs: minimalComposed.stats.dirs,
    deps: minimalComposed.stats.deps + minimalComposed.stats.devDeps,
  };

  // 深度优先取前几个节点，作为卡片里的缩略目录
  function previewPaths(tree, limit) {
    const result = [];
    const walk = (node, depth) => {
      for (const child of node.children) {
        if (result.length >= limit) return;
        result.push({ name: child.name, type: child.type, depth });
        if (child.type === 'dir') walk(child, depth + 1);
      }
    };
    walk(tree, 0);
    return result;
  }

  function showToast(message) {
    toast.value = message;
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toast.value = '';
    }, 1800);
  }

  async function copyText(text, message) {
    try {
      await navigator.clipboard.writeText(text);
      showToast(message);
    } catch (error) {
      showToast('复制失败，请手动选择文本');
    }
  }

  function copyCommand() {
    const pm = selections.value.packageManager;
    const install = pm === 'npm' ? 'npm install' : pm === 'yarn' ? 'yarn' : 'pnpm install';
    const dev = pm === 'npm' ? 'npm run dev' : `${pm} dev`;
    copyText(`${install}\n${dev}`, '已复制安装与启动命令');
  }

  function shareLink() {
    syncUrl();
    copyText(window.location.href, '分享链接已复制');
  }

  // 下载压缩包：动态加载打包模块，避免 ZIP 逻辑进入首屏 chunk
  async function downloadZip() {
    if (downloading.value) return;
    downloading.value = true;
    try {
      const { downloadProject } = await import('./common/utils/download.js');
      const result = await downloadProject(project.value);
      showToast(`已生成 ${result.files} 个文件的压缩包`);
    } catch (error) {
      showToast('打包失败，请重试');
    } finally {
      downloading.value = false;
    }
  }

  function syncUrl() {
    writeSelectionsToLocation(
      selections.value,
      presetId.value === 'minimal' ? null : presetId.value,
    );
  }

  // 支持直接打开带配置参数的分享链接
  onMounted(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const presetParam = params.get('preset');
    const stored = readSelectionsFromLocation();

    if (stored) {
      applySelections(stored, { resetDiff: true, preset: presetParam });
      stage.value = 'studio';
      return;
    }
    if (presetParam && (getPreset(presetParam) || presetParam === 'minimal')) {
      enterStudio(presetParam);
    }
  });
</script>

<style scoped>
  .sc-header {
    position: relative;
    z-index: 1;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    height: 56px;
    padding: 0 16px;
    border-bottom: 1px solid var(--sc-line);
    background: rgba(6, 11, 20, 0.82);
    backdrop-filter: blur(8px);
  }

  .sc-header__brand {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
  }

  .sc-header__back {
    width: 28px;
    height: 28px;
    border: 1px solid var(--sc-line);
    border-radius: 6px;
    background: transparent;
    color: var(--sc-muted);
    font-size: 14px;
    cursor: pointer;
  }

  .sc-header__back:hover {
    border-color: var(--sc-line-strong);
    color: var(--sc-text);
  }

  .sc-header h1 {
    margin: 0;
    color: var(--sc-text);
    font-size: 14px;
    font-weight: 600;
    letter-spacing: 0.04em;
  }

  .sc-header p {
    margin: 1px 0 0;
    color: var(--sc-faint);
    font-size: 10.5px;
  }

  .sc-header__meta {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  .sc-main {
    position: relative;
    z-index: 1;
    display: grid;
    grid-template-columns: 256px minmax(0, 1fr) 376px;
    gap: 10px;
    height: calc(100vh - 56px - 44px);
    padding: 10px 12px;
  }

  .sc-col {
    display: flex;
    flex-direction: column;
    min-height: 0;
    border: 1px solid var(--sc-line);
    border-radius: 10px;
    background: var(--sc-panel);
    backdrop-filter: blur(6px);
    overflow: hidden;
  }

  .sc-col--center {
    background: rgba(10, 18, 31, 0.82);
  }

  .sc-tabs {
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 7px 10px 0;
    border-bottom: 1px solid var(--sc-line);
  }

  .sc-tabs button {
    display: flex;
    align-items: center;
    gap: 5px;
    padding: 7px 12px;
    border: none;
    border-bottom: 2px solid transparent;
    background: transparent;
    color: var(--sc-muted);
    font-size: 12px;
    cursor: pointer;
  }

  .sc-tabs button:hover {
    color: var(--sc-text);
  }

  .sc-tabs button.is-active {
    border-bottom-color: var(--sc-accent);
    color: var(--sc-accent);
  }

  .sc-tabs button em {
    padding: 0 4px;
    border-radius: 6px;
    background: var(--sc-warn-soft);
    color: var(--sc-warn);
    font-size: 9px;
    font-style: normal;
    line-height: 14px;
  }

  .sc-tabs__hint {
    margin-left: auto;
    padding-bottom: 6px;
    color: var(--sc-faint);
    font-size: 10px;
  }

  .sc-center__body {
    flex: 1;
    min-height: 0;
  }

  .sc-toast {
    position: fixed;
    left: 50%;
    bottom: 62px;
    z-index: 900;
    padding: 8px 16px;
    border: 1px solid rgba(62, 224, 197, 0.4);
    border-radius: 8px;
    background: rgba(8, 20, 32, 0.96);
    color: var(--sc-accent);
    font-size: 12px;
    transform: translateX(-50%);
    box-shadow: 0 10px 30px rgba(0, 0, 0, 0.4);
  }

  .toast-enter-active,
  .toast-leave-active {
    transition: opacity 0.2s ease, transform 0.2s ease;
  }

  .toast-enter-from,
  .toast-leave-to {
    opacity: 0;
    transform: translate(-50%, 6px);
  }

  /* 窄屏：三栏改为纵向堆叠，避免互相挤压 */
  @media (max-width: 1180px) {
    .scaffold-page {
      height: auto;
      min-height: 100vh;
      overflow: auto;
    }

    .sc-main {
      display: flex;
      flex-direction: column;
      height: auto;
    }

    .sc-col--left {
      height: 46vh;
    }

    .sc-col--center {
      height: 62vh;
    }

    .sc-col--right {
      height: 56vh;
    }

    .sc-header__meta .sc-chip {
      display: none;
    }

    .sc-tabs__hint {
      display: none;
    }
  }
</style>
