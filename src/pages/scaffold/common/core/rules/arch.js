// 架构规则：路由、状态、请求、权限
import * as arch from '../templates/arch.js';
import * as base from '../templates/base.js';

const file = (path, purpose, content, lang) => ({ path, purpose, content, lang });

// ===== Vue Router =====
export const vueRouterRule = {
  id: 'arch/router-vue',
  label: 'Vue Router 路由',
  group: 'arch',
  optionId: 'router',
  valueId: 'vue-router',
  when: (ctx) => ctx.isVue && ctx.hasRouter,
  apply: (ctx) => ({
    nodes: [
      file(ctx.s(`router/index.${ctx.ext}`), '路由表：页面组件懒加载，守卫在此注册', arch.routerVue(ctx), ctx.ext),
      file(
        ctx.s('views/HomeView.vue'),
        '路由首页：引用通用卡片，并按需展示状态示例',
        arch.homeViewVue(ctx),
        'vue',
      ),
      file(ctx.s('views/AboutView.vue'), '路由关于页：验证嵌套与懒加载是否正常', arch.aboutViewVue(ctx), 'vue'),
      { ...file(ctx.appPath, '根组件：路由模式下只保留布局与 RouterView 出口', base.appVueRouter(ctx), 'vue'), replace: true },
    ],
    fragments: [
      { target: 'entry', kind: 'import', code: `import router from './router';`, order: 20 },
      { target: 'entry', kind: 'body', code: 'app.use(router);', order: 20 },
    ],
    deps: ['vue-router'],
  }),
};

// ===== React Router =====
export const reactRouterRule = {
  id: 'arch/router-react',
  label: 'React Router 路由',
  group: 'arch',
  optionId: 'router',
  valueId: 'react-router',
  when: (ctx) => ctx.isReact && ctx.hasRouter,
  apply: (ctx) => ({
    nodes: [
      file(
        ctx.s(`router/index.${ctx.jsxExt}`),
        '路由表：createBrowserRouter 定义布局与子路由',
        arch.routerReact(ctx),
        ctx.jsxExt,
      ),
      file(ctx.s(`pages/Home.${ctx.jsxExt}`), '路由首页：引用通用卡片，并按需展示状态示例', arch.homePageReact(ctx), ctx.jsxExt),
      file(ctx.s(`pages/About.${ctx.jsxExt}`), '路由关于页：验证嵌套与懒加载是否正常', arch.aboutPageReact(), ctx.jsxExt),
      { ...file(ctx.appPath, '根组件：路由模式下作为布局，用 Outlet 渲染子路由', base.appReactRouter(ctx), ctx.jsxExt), replace: true },
    ],
    fragments: [
      { target: 'entry', kind: 'import', code: `import { router } from './router';`, order: 20 },
    ],
    deps: ['react-router-dom'],
  }),
};

// ===== 无路由 =====
export const noRouterRule = {
  id: 'arch/router-none',
  label: '单页结构（无路由）',
  group: 'arch',
  optionId: 'router',
  valueId: 'none',
  when: (ctx) => !ctx.hasRouter,
  apply: () => ({ nodes: [] }),
};

// ===== Pinia =====
export const piniaRule = {
  id: 'arch/state-pinia',
  label: 'Pinia 状态管理',
  group: 'arch',
  optionId: 'state',
  valueId: 'pinia',
  when: (ctx) => ctx.isVue && ctx.selections.state === 'pinia',
  apply: (ctx) => ({
    nodes: [
      file(ctx.s(`stores/index.${ctx.ext}`), '状态容器入口：创建并导出唯一的 Pinia 实例', arch.storePiniaIndex(), ctx.ext),
      file(ctx.s(`stores/counter.${ctx.ext}`), '示例 store：演示 state 与 action 的组织方式', arch.storePiniaCounter(ctx), ctx.ext),
    ],
    fragments: [
      { target: 'entry', kind: 'import', code: `import pinia from './stores';`, order: 30 },
      { target: 'entry', kind: 'body', code: 'app.use(pinia);', order: 30 },
    ],
    deps: ['pinia'],
  }),
};

// ===== Zustand =====
export const zustandRule = {
  id: 'arch/state-zustand',
  label: 'Zustand 状态管理',
  group: 'arch',
  optionId: 'state',
  valueId: 'zustand',
  when: (ctx) => ctx.isReact && ctx.selections.state === 'zustand',
  apply: (ctx) => ({
    nodes: [
      file(
        ctx.s(`store/useCounter.${ctx.ext}`),
        '示例 store：用 create 定义状态与更新函数，无需 Provider',
        arch.storeZustand(ctx),
        ctx.ext,
      ),
    ],
    deps: ['zustand'],
  }),
};

export const noStateRule = {
  id: 'arch/state-none',
  label: '无全局状态',
  group: 'arch',
  optionId: 'state',
  valueId: 'none',
  when: (ctx) => !ctx.hasState,
  apply: () => ({ nodes: [] }),
};

// ===== Axios =====
export const axiosRule = {
  id: 'arch/request-axios',
  label: 'Axios 请求封装',
  group: 'arch',
  optionId: 'request',
  valueId: 'axios',
  when: (ctx) => ctx.selections.request === 'axios',
  apply: (ctx) => ({
    nodes: [
      file(
        ctx.s(`api/request.${ctx.ext}`),
        '请求实例：统一 baseURL、超时、鉴权头与响应解包',
        arch.requestAxios(ctx),
        ctx.ext,
      ),
      file(
        ctx.s(`api/modules/user.${ctx.ext}`),
        '按业务域拆分的接口文件，避免请求散落在组件里',
        arch.apiUser(ctx),
        ctx.ext,
      ),
    ],
    deps: ['axios'],
  }),
};

// ===== Fetch =====
export const fetchRule = {
  id: 'arch/request-fetch',
  label: 'Fetch 请求封装',
  group: 'arch',
  optionId: 'request',
  valueId: 'fetch',
  when: (ctx) => ctx.selections.request === 'fetch',
  apply: (ctx) => ({
    nodes: [
      file(
        ctx.s(`api/request.${ctx.ext}`),
        '基于 fetch 的请求封装：AbortController 控制超时',
        arch.requestFetch(ctx),
        ctx.ext,
      ),
      file(
        ctx.s(`api/modules/user.${ctx.ext}`),
        '按业务域拆分的接口文件，避免请求散落在组件里',
        arch.apiUser(ctx),
        ctx.ext,
      ),
    ],
  }),
};

export const noRequestRule = {
  id: 'arch/request-none',
  label: '无请求层',
  group: 'arch',
  optionId: 'request',
  valueId: 'none',
  when: (ctx) => ctx.selections.request === 'none',
  apply: () => ({ nodes: [] }),
};

// ===== 路由守卫 =====
export const authRule = {
  id: 'arch/auth-guard',
  label: '路由守卫与登录页',
  group: 'arch',
  optionId: 'auth',
  valueId: 'guard',
  when: (ctx) => ctx.hasAuth,
  apply: (ctx) => {
    if (ctx.isVue) {
      return {
        nodes: [
          file(ctx.s(`router/guard.${ctx.ext}`), '全局守卫：未登录跳转登录页并携带回跳地址', arch.guardVue(ctx), ctx.ext),
          file(ctx.s('views/LoginView.vue'), '登录页：演示写入登录态后回跳来源页面', arch.loginViewVue(ctx), 'vue'),
          {
            ...file(
              ctx.s(`router/index.${ctx.ext}`),
              '路由表：在原有路由上注册守卫与登录页',
              arch.routerVue(ctx),
              ctx.ext,
            ),
            replace: true,
          },
        ],
      };
    }
    return {
      nodes: [
        file(ctx.s(`router/guard.${ctx.jsxExt}`), '权限组件：未登录时重定向到登录页', arch.guardReact(ctx), ctx.jsxExt),
        file(ctx.s(`pages/Login.${ctx.jsxExt}`), '登录页：演示写入登录态后回跳来源页面', arch.loginPageReact(ctx), ctx.jsxExt),
        {
          ...file(
            ctx.s(`router/index.${ctx.jsxExt}`),
            '路由表：用 RequireAuth 包裹布局并注册登录页',
            arch.routerReact(ctx),
            ctx.jsxExt,
          ),
          replace: true,
        },
      ],
    };
  },
};

export const noAuthRule = {
  id: 'arch/auth-none',
  label: '无权限控制',
  group: 'arch',
  optionId: 'auth',
  valueId: 'none',
  when: (ctx) => !ctx.hasAuth,
  apply: () => ({ nodes: [] }),
};

export const archRules = [
  vueRouterRule,
  reactRouterRule,
  noRouterRule,
  piniaRule,
  zustandRule,
  noStateRule,
  axiosRule,
  fetchRule,
  noRequestRule,
  authRule,
  noAuthRule,
];
