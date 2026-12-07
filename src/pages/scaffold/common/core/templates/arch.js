// 架构模板：路由、页面、状态、请求、权限
import { vueScript } from './base.js';

// ===== Vue 路由 =====
export function routerVue(ctx) {
  const history = ctx.isVite ? 'createWebHistory(import.meta.env.BASE_URL)' : 'createWebHistory()';
  const guardImport = ctx.hasAuth ? `import { setupGuard } from './guard';\n` : '';
  const guardSetup = ctx.hasAuth ? '\n// 注册全局守卫：未登录跳转登录页\nsetupGuard(router);\n' : '';
  const loginRoute = ctx.hasAuth
    ? `    { path: '/login', name: 'login', component: () => import('../views/LoginView.vue') },\n`
    : '';
  return `import { createRouter, createWebHistory } from 'vue-router';
${guardImport}
// 路由表：页面组件全部懒加载，首屏只加载当前路由
const routes = [
  { path: '/', name: 'home', component: () => import('../views/HomeView.vue') },
  { path: '/about', name: 'about', component: () => import('../views/AboutView.vue') },
${loginRoute}];

const router = createRouter({
  history: ${history},
  routes,
});
${guardSetup}
export default router;
`;
}

// Vue 首页
export function homeViewVue(ctx) {
  const storeImport = ctx.hasState && ctx.selections.state === 'pinia'
    ? `import { useCounterStore } from '../stores/counter';\n`
    : '';
  const storeInit = ctx.hasState && ctx.selections.state === 'pinia'
    ? `\n// 用一个小计数器演示跨组件状态\nconst counter = useCounterStore();\n`
    : '';
  const counterBlock = ctx.hasState && ctx.selections.state === 'pinia'
    ? `      <p>计数：{{ counter.count }}</p>
      <button type="button" @click="counter.increment()">加一</button>
`
    : `      <p>这是路由首页，编辑 src/views/HomeView.vue 开始开发。</p>
`;
  return `${vueScript(ctx)}
  import BaseCard from '../components/BaseCard.vue';
${storeImport}${storeInit}</script>

<template>
  <BaseCard title="首页">
${counterBlock}  </BaseCard>
</template>
`;
}

// Vue 关于页
export function aboutViewVue(ctx) {
  return `${vueScript(ctx)}</script>

<template>
  <div class="about-view">
    <h1>关于</h1>
    <p>这是一个由脚手架生成器推导出的页面占位，用来验证路由与懒加载是否正常。</p>
  </div>
</template>
`;
}

// Vue 登录页
export function loginViewVue(ctx) {
  const lang = ctx.isTS ? ' lang="ts"' : '';
  return `<script setup${lang}>
  import { ref } from 'vue';
  import { useRoute, useRouter } from 'vue-router';

  const name = ref('');
  const route = useRoute();
  const router = useRouter();

  // 演示用登录：写入一个 token，然后回跳来源页面
  function submit() {
    localStorage.setItem('token', name.value || 'demo');
    const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : '/';
    router.replace(redirect);
  }
</script>

<template>
  <form class="login-view" @submit.prevent="submit">
    <h1>登录</h1>
    <input v-model="name" type="text" placeholder="输入用户名" />
    <button type="submit">登录</button>
  </form>
</template>
`;
}

// Vue 路由守卫
export function guardVue(ctx) {
  const typeImport = ctx.isTS ? `import type { Router } from 'vue-router';\n\n` : '';
  const typeAnno = ctx.isTS ? ': Router' : '';
  return `${typeImport}// 不需要登录即可访问的路径
const WHITE_LIST = ['/login'];

export function setupGuard(router${typeAnno}) {
  router.beforeEach((to) => {
    const token = localStorage.getItem('token');
    if (token || WHITE_LIST.includes(to.path)) return true;
    return { path: '/login', query: { redirect: to.fullPath } };
  });
}
`;
}

// ===== React 路由 =====
export function routerReact(ctx) {
  const guardImport = ctx.hasAuth ? `import { RequireAuth } from './guard';\n` : '';
  const loginImport = ctx.hasAuth ? `import Login from '../pages/Login';\n` : '';
  const rootElement = ctx.hasAuth ? '<RequireAuth><App /></RequireAuth>' : '<App />';
  const loginRoute = ctx.hasAuth ? `  { path: '/login', element: <Login /> },\n` : '';
  return `import { createBrowserRouter } from 'react-router-dom';
import App from '../App';
import Home from '../pages/Home';
import About from '../pages/About';
${guardImport}${loginImport}
// 数据路由：根路由承载布局，子路由渲染页面
export const router = createBrowserRouter([
  {
    path: '/',
    element: ${rootElement},
    children: [
      { index: true, element: <Home /> },
      { path: 'about', element: <About /> },
    ],
  },
${loginRoute}]);
`;
}

// React 首页
export function homePageReact(ctx) {
  const storeImport = ctx.hasState && ctx.selections.state === 'zustand'
    ? `import { useCounterStore } from '../store/useCounter';\n`
    : '';
  const storeInit = ctx.hasState && ctx.selections.state === 'zustand'
    ? `  // 用一个小计数器演示跨组件状态\n  const { count, increment } = useCounterStore();\n`
    : '';
  const counterBlock = ctx.hasState && ctx.selections.state === 'zustand'
    ? `      <p>计数：{count}</p>
      <button type="button" onClick={increment}>加一</button>
`
    : `      <p>这是路由首页，编辑 src/pages/Home.tsx 开始开发。</p>
`;
  return `import BaseCard from '../components/BaseCard';
${storeImport}
export default function Home() {
${storeInit}  return (
    <BaseCard title="首页">
${counterBlock}    </BaseCard>
  );
}
`;
}

// React 关于页
export function aboutPageReact() {
  return `export default function About() {
  return (
    <div className="about-view">
      <h1>关于</h1>
      <p>这是一个由脚手架生成器推导出的页面占位，用来验证路由与懒加载是否正常。</p>
    </div>
  );
}
`;
}

// React 登录页
export function loginPageReact(ctx) {
  const stateType = ctx.isTS
    ? `  const from = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname || '/';\n`
    : `  const from = location.state?.from?.pathname || '/';\n`;
  const eventType = '';
  const reactImport = ctx.isTS ? `import type { FormEvent } from 'react';\n` : '';
  const handlerParam = ctx.isTS ? 'event: FormEvent<HTMLFormElement>' : 'event';
  return `import { useState } from 'react';
${reactImport}import { useLocation, useNavigate } from 'react-router-dom';

export default function Login() {
  const [name, setName] = useState('');
  const navigate = useNavigate();
  const location = useLocation();
${stateType}
  // 演示用登录：写入一个 token，然后回跳来源页面
  function submit(${handlerParam}) {
    event.preventDefault();
    localStorage.setItem('token', name || 'demo');
    navigate(from, { replace: true });
  }

  return (
    <form className="login-view" onSubmit={submit}>
      <h1>登录</h1>
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="输入用户名" />
      <button type="submit">登录</button>
    </form>
  );
}
`;
}

// React 路由守卫
export function guardReact(ctx) {
  const typeImport = ctx.isTS ? `import type { ReactNode } from 'react';\n` : '';
  const propsType = ctx.isTS ? '({ children }: { children: ReactNode })' : '({ children })';
  return `import { Navigate, useLocation } from 'react-router-dom';
${typeImport}
// 未登录时跳转登录页，登录后可通过 state.from 回跳
export function RequireAuth${propsType} {
  const token = localStorage.getItem('token');
  const location = useLocation();

  if (!token) {
    return <Navigate to="/login" replace state={{ from: location }} />;
  }

  return <>{children}</>;
}
`;
}

// ===== Pinia =====
export function storePiniaIndex() {
  return `import { createPinia } from 'pinia';

// 单独导出实例，便于在 main 与测试中复用同一份状态容器
const pinia = createPinia();

export default pinia;
`;
}

export function storePiniaCounter(ctx) {
  return `import { defineStore } from 'pinia';

export const useCounterStore = defineStore('counter', {
  state: () => ({ count: 0 }),
  actions: {
    increment() {
      this.count += 1;
    },
  },
});
`;
}

// ===== Zustand =====
export function storeZustand(ctx) {
  if (ctx.isTS) {
    return `import { create } from 'zustand';

interface CounterState {
  count: number;
  increment: () => void;
}

export const useCounterStore = create<CounterState>((set) => ({
  count: 0,
  increment: () => set((state) => ({ count: state.count + 1 })),
}));
`;
  }
  return `import { create } from 'zustand';

export const useCounterStore = create((set) => ({
  count: 0,
  increment: () => set((state) => ({ count: state.count + 1 })),
}));
`;
}

// ===== 请求封装 =====
export function requestAxios(ctx) {
  const base = ctx.isVite
    ? `import.meta.env.VITE_API_BASE || '/api'`
    : `'/api' /* Webpack 项目通过代理转发，部署时由 nginx 配置 */`;
  if (ctx.isTS) {
    return `import axios from 'axios';

// 统一请求实例：超时、鉴权头、响应解包都在这里处理
const request = axios.create({
  baseURL: ${base},
  timeout: 10000,
});

request.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = \`Bearer \${token}\`;
  return config;
});

request.interceptors.response.use(
  (response) => response.data,
  (error) => Promise.reject(error),
);

export default request;
`;
  }
  return `import axios from 'axios';

// 统一请求实例：超时、鉴权头、响应解包都在这里处理
const request = axios.create({
  baseURL: ${base},
  timeout: 10000,
});

request.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) config.headers.Authorization = \`Bearer \${token}\`;
  return config;
});

request.interceptors.response.use(
  (response) => response.data,
  (error) => Promise.reject(error),
);

export default request;
`;
}

export function requestFetch(ctx) {
  const base = ctx.isVite ? `import.meta.env.VITE_API_BASE || '/api'` : `'/api'`;
  const generic = ctx.isTS ? '<T>' : '';
  const optionsType = ctx.isTS ? 'RequestOptions' : '';
  return `${ctx.isTS ? `export interface RequestOptions extends RequestInit {
  timeout?: number;
}

` : ''}// 基于 fetch 的轻量封装：AbortController 控制超时，统一抛出 HTTP 错误
export async function request${generic}(url${ctx.isTS ? ': string' : ''}, options${ctx.isTS ? ': RequestOptions' : ''} = {}) {
  const { timeout = 10000, ...rest } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);

  try {
    const response = await fetch(\`${base}\${url}\`, { ...rest, signal: controller.signal });
    if (!response.ok) throw new Error(\`HTTP \${response.status}\`);
    return (await response.json())${ctx.isTS ? ' as T' : ''};
  } finally {
    clearTimeout(timer);
  }
}
`;
}

export function apiUser(ctx) {
  if (ctx.selections.request === 'fetch') {
    return `import { request } from '../request';

${ctx.isTS ? `export interface UserProfile {
  id: number;
  name: string;
}

` : ''}export const fetchProfile = () => request${ctx.isTS ? '<UserProfile>' : ''}('/user/profile');
`;
  }
  return `import request from '../request';

${ctx.isTS ? `export interface UserProfile {
  id: number;
  name: string;
}

` : ''}// 第二个泛型用于对齐响应拦截器已经解包 data 的行为
export const fetchProfile = () => request.get${ctx.isTS ? '<UserProfile, UserProfile>' : ''}('/user/profile');
`;
}
