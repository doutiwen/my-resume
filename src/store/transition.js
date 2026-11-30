// 跨路由过渡遮罩状态：首页点击行星后亮起，新页面挂载后淡出
//
// 为什么放在 pinia 而不是首页组件里？
// 遮罩必须活过路由切换（首页会被卸载）：如果遮罩随首页销毁，跳转瞬间就会闪一下空白。
// 放在全局 store + app.vue 的遮罩组件里，才能实现「旧页面亮起 → 新页面淡出」的衔接。
//
// 状态流转：
//   start()  → active=true, color=行星主色     （首页点击时调用）
//   （router.push 切换到目标页）
//   路由 watch → 120ms 后 reset() → active=false（遮罩组件淡出，见 TransitionOverlay）
import { defineStore } from 'pinia';
import { ref } from 'vue';

export const useTransitionStore = defineStore('transition', () => {
  // active 控制遮罩是否挂载，color 是遮罩底色（取目标行星的 themeColor）
  const active = ref(false);
  const color = ref('#04060f');

  /** 启动遮罩，color 取目标行星的主色调 */
  function start(options = {}) {
    color.value = options.color || '#04060f';
    active.value = true;
  }

  /** 关闭遮罩（组件内部监听路由变化后调用） */
  function reset() {
    active.value = false;
  }

  return { active, color, start, reset };
});

export default useTransitionStore;
