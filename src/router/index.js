import { createRouter, createWebHistory } from 'vue-router';
import routes from '~pages';

// 访问站点根路径时进入太阳系首页（/home）
// 知识点：~pages 由 vite-plugin-pages 按 src/pages 目录自动生成，这里只做补充而不是改写文件路由；
// 先判断是否已有 '/' 路由，避免将来在 pages 下新建 index.vue 时出现重复路径告警。
if (!routes.some((route) => route.path === '/')) {
  routes.unshift({ path: '/', redirect: '/home' });
}

const router = createRouter({
  history: createWebHistory(),
  routes,
});

export default router;
