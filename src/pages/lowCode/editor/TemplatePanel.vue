<template>
  <aside class="tpl">
    <p class="tpl__tip">选一个场景开始：套用会整份替换当前画布，可随时撤销。</p>
    <div class="tpl__list">
      <article
        v-for="item in templates"
        :key="item.id"
        class="card"
        role="button"
        tabindex="0"
        @click="use(item)"
        @keydown.enter="use(item)"
        @keydown.space.prevent="use(item)"
      >
        <div class="card__cover" :class="`cover--${item.cover}`" aria-hidden="true">
          <template v-if="item.cover === 'hero'">
            <span class="bar bar--title" />
            <span class="bar bar--line" />
            <span class="bar bar--line bar--short" />
            <span class="chips"><i /><i /></span>
          </template>

          <template v-else-if="item.cover === 'dashboard'">
            <span class="stats"><i /><i /><i /><i /></span>
            <span class="bar bar--line bar--short" />
            <span class="bar bar--block" />
          </template>

          <template v-else-if="item.cover === 'form'">
            <span class="bar bar--title" />
            <span class="field" />
            <span class="field" />
            <span class="chips"><i class="chip--wide" /></span>
          </template>

          <template v-else-if="item.cover === 'profile'">
            <span class="avatar" />
            <span class="bar bar--line" />
            <span class="bar bar--line bar--short" />
          </template>

          <template v-else>
            <span class="plus">+</span>
          </template>
        </div>

        <div class="card__body">
          <div class="card__head">
            <h4 class="card__title">{{ item.title }}</h4>
            <span v-if="item.badge" class="card__badge">{{ item.badge }}</span>
          </div>
          <p class="card__desc">{{ item.desc }}</p>
          <div class="card__foot">
            <span class="card__tags">{{ item.tags.join(' · ') }}</span>
            <!-- 按钮与整卡点击是同一个动作，这里必须阻止冒泡，避免一次点击套用两次 -->
            <button type="button" class="card__use" @click.stop="use(item)">
              {{ item.cover === 'blank' ? '新建空白页' : '使用此模板' }}
            </button>
          </div>
        </div>
      </article>
    </div>
  </aside>
</template>

<script setup>
import { TEMPLATES } from '../demo/templates';

// 面板只消费模板元信息，套用动作交给编辑器统一处理
const templates = TEMPLATES;
const emit = defineEmits(['use']);

// 整卡与按钮共用一个入口，避免用户找不到套用位置
function use(item) {
  emit('use', item.id);
}
</script>

<style scoped>
.tpl {
  display: flex;
  flex-direction: column;
  height: 100%;
  overflow: hidden;
}
.tpl__tip {
  margin: 0;
  padding: 12px 12px 4px;
  font-size: 12px;
  line-height: 1.7;
  color: #8c959f;
}
.tpl__list {
  flex: 1;
  overflow: auto;
  padding: 8px 12px 16px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.card {
  overflow: hidden;
  border: 1px solid #e4e8ee;
  border-radius: 10px;
  background: #fff;
  cursor: pointer;
  transition: border-color 0.15s ease, box-shadow 0.15s ease, transform 0.15s ease;
}
.card:hover {
  border-color: #1677ff;
  box-shadow: 0 4px 12px rgba(22, 119, 255, 0.08);
  transform: translateY(-1px);
}
/* 键盘可达：整卡是 role=button，聚焦时给出可见轮廓 */
.card:focus-visible {
  outline: 2px solid #1677ff;
  outline-offset: 2px;
}

/* 封面只用几何块示意版式，不伪造真实页面内容 */
.card__cover {
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: 6px;
  height: 92px;
  padding: 12px;
  border-bottom: 1px solid #e4e8ee;
  background: #f2f5fa;
}
.bar {
  display: block;
  border-radius: 3px;
  background: #c9d6e8;
}
.bar--title {
  width: 68%;
  height: 10px;
  background: #9db7d8;
}
.bar--line {
  width: 100%;
  height: 6px;
}
.bar--short {
  width: 52%;
}
.bar--block {
  height: 26px;
  background: #dbe5f2;
}
.chips {
  display: flex;
  gap: 6px;
  margin-top: auto;
}
.chips i {
  width: 44px;
  height: 14px;
  border-radius: 4px;
  background: #1677ff;
}
.chips i + i {
  background: #cfe0ff;
}
.chip--wide {
  width: 72px !important;
}

.cover--dashboard .stats {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
}
.cover--dashboard .stats i {
  height: 20px;
  border-radius: 3px;
  background: #dbe5f2;
}

.cover--form .field {
  display: block;
  height: 12px;
  border: 1px solid #cfd9e6;
  border-radius: 3px;
  background: #fff;
}

.cover--profile {
  display: grid;
  grid-template-columns: 40px 1fr;
  grid-template-rows: 10px 6px;
  gap: 8px 10px;
  align-content: center;
}
.cover--profile .avatar {
  grid-row: 1 / span 2;
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: #1677ff;
}
.cover--profile .bar--line {
  align-self: center;
}

.cover--blank {
  align-items: center;
  justify-content: center;
}
.plus {
  font-size: 28px;
  line-height: 1;
  color: #9db7d8;
}

.card__body {
  padding: 10px 12px 12px;
}
.card__head {
  display: flex;
  align-items: center;
  gap: 8px;
}
.card__title {
  margin: 0;
  font-size: 13px;
  font-weight: 600;
  color: #1f2328;
}
.card__badge {
  padding: 1px 6px;
  border-radius: 999px;
  background: #eef4ff;
  color: #1677ff;
  font-size: 10px;
  line-height: 16px;
}
.card__desc {
  margin: 4px 0 8px;
  font-size: 12px;
  line-height: 1.65;
  color: #57606a;
}
.card__foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.card__tags {
  overflow: hidden;
  font-size: 11px;
  color: #a3acb6;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.card__use {
  flex-shrink: 0;
  padding: 5px 12px;
  border: none;
  border-radius: 6px;
  background: #1677ff;
  color: #fff;
  font-size: 12px;
  font-weight: 500;
  cursor: pointer;
  transition: opacity 0.15s ease;
}
.card__use:hover {
  opacity: 0.86;
}
</style>
