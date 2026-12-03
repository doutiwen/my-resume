// 注册表：组件来自本地或远端，内核只认 provider，不关心来源
import { GROUP, SDK_VERSION } from './constants';
import { isSdkCompatible } from './manifest';

const PROVIDER_MODES = [
  'local',
  'federation',
  'esm',
  'webcomponent',
  'iframe',
];

export class WidgetRegistry {
  constructor() {
    this.providers = new Map(); // providerId -> provider
    this.manifests = new Map(); // type -> manifest
    this.errors = []; // 加载/校验失败记录，降级而不抛出
    this.hydrated = false;
  }

  // 注册组件来源；同一 id 重复注册视为配置错误
  registerProvider(provider) {
    if (!provider || !provider.id) {
      throw new Error('[lc] provider 缺少 id');
    }
    if (!PROVIDER_MODES.includes(provider.mode)) {
      throw new Error(`[lc] provider ${provider.id} 的 mode 不合法: ${provider.mode}`);
    }
    if (typeof provider.load !== 'function') {
      throw new Error(`[lc] provider ${provider.id} 缺少 load()`);
    }
    if (this.providers.has(provider.id)) {
      throw new Error(`[lc] provider 重复注册: ${provider.id}`);
    }
    this.providers.set(provider.id, provider);
  }

  // 并行拉取全部 provider；单个失败不影响其它来源
  async hydrate() {
    this.errors = [];
    this.hydrated = false;
    const entries = [...this.providers.values()];
    const results = await Promise.allSettled(entries.map((item) => item.load()));

    results.forEach((result, index) => {
      const provider = entries[index];
      if (result.status === 'rejected') {
        this.errors.push({
          providerId: provider.id,
          message: result.reason?.message || String(result.reason),
        });
        return;
      }
      for (const manifest of result.value || []) {
        if (!manifest || !manifest.type) {
          this.errors.push({ providerId: provider.id, message: '存在缺少 type 的组件描述' });
          continue;
        }
        if (!isSdkCompatible(manifest.sdkVersion)) {
          this.errors.push({
            providerId: provider.id,
            message: `${manifest.type} 契约版本 ${manifest.sdkVersion} 与宿主 ${SDK_VERSION} 不兼容`,
          });
          continue;
        }
        if (this.manifests.has(manifest.type)) {
          this.errors.push({
            providerId: provider.id,
            message: `组件类型重复: ${manifest.type}`,
          });
          continue;
        }
        this.manifests.set(manifest.type, manifest);
      }
    });

    this.hydrated = true;
    return this;
  }

  has(type) {
    return this.manifests.has(type);
  }

  get(type) {
    return this.manifests.get(type);
  }

  // 按分组筛出可见组件
  list(filter = {}) {
    const all = [...this.manifests.values()];
    if (!filter.group) return all;
    return all.filter((manifest) => manifest.group === filter.group);
  }

  // 按固定顺序返回有组件的分组，避免面板顺序抖动
  groups() {
    const used = new Set(this.list().map((manifest) => manifest.group));
    return Object.values(GROUP).filter((group) => used.has(group));
  }

  clear() {
    this.manifests.clear();
    this.providers.clear();
    this.errors = [];
    this.hydrated = false;
  }
}

// 全局默认注册表
export const registry = new WidgetRegistry();

// 属性控件注册表：控件实现由编辑器提供，内核只认 key
export class ControlRegistry {
  constructor() {
    this.controls = new Map();
  }

  register(key, component) {
    this.controls.set(key, component);
  }

  has(key) {
    return this.controls.has(key);
  }

  get(key) {
    return this.controls.get(key);
  }

  list() {
    return [...this.controls.keys()];
  }
}

export const controls = new ControlRegistry();
