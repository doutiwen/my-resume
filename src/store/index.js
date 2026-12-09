import { defineStore } from 'pinia';
import routes from '~pages';

// 注意：路由由 vite-plugin-pages 生成，路径会被统一转成小写
// （例如 src/pages/3D 生成的是 /3d，bigScreen 生成的是 /bigscreen），
// 所以这里的键必须用小写，否则永远匹配不上，标题会回落成路由名。
const routeTitleMap = {
  '/': '个人简介',
  '/3d': '3D智慧园区',
  '/bigscreen': '数据大屏',
  '/home': '首页',
};

/** 按路径取中文标题，大小写不敏感，避免再因大小写不一致丢标题 */
const resolveRouteTitle = (path = '') => routeTitleMap[path] || routeTitleMap[path.toLowerCase()] || '';

const filterMenus = (routes) => {
  return routes
    .filter((route) => route.path !== '/:pathMatch(.*)' && route.path !== '/:pathMatch(.*)*')
    .map((route) => ({
      path: route.path,
      title: route.meta?.title || resolveRouteTitle(route.path) || route.name || route.path,
    }));
};

export const useStore = defineStore('store', () => {
  const menus = ref(filterMenus(routes));

  return {
    menus,
  };
});

export default useStore;
