import { EventQueue } from './events.js';
import { mulberry32 } from './random.js';

const DEFAULT_SEED = 0x9e3779b9;

/**
 * ECS 的 World：实体集合 + 按组件类型分表 + 查询缓存 + 延迟结构变更。
 *
 * 设计取舍：
 * - 用 Map 按组件类型存储，牺牲一点理论性能，换来可读性和可调试性；
 * - 查询结果缓存，只在实体/组件结构变化时失效；
 * - spawn/destroy 在系统运行中只登记，由 flush 统一执行。
 */
export class World {
  constructor() {
    this.entities = new Set();
    this.stores = new Map(); // 组件名 -> Map<Entity, data>
    this.queryCache = new Map(); // "a|b" -> { version, result }
    this.version = 0; // 只在结构变化时 +1
    this.nextEntity = 1;
    this.commands = [];
    this.events = new EventQueue();
    this.meta = { score: 0, playerEntity: 0 };
    this.seed = DEFAULT_SEED;
    this.random = mulberry32(this.seed);
  }

  get entityCount() {
    return this.entities.size;
  }

  createEntity() {
    const entity = this.nextEntity++;
    this.entities.add(entity);
    this.version++;
    return entity;
  }

  add(entity, def, init = {}) {
    let store = this.stores.get(def.name);
    if (!store) {
      store = new Map();
      this.stores.set(def.name, store);
    }
    const data = Object.assign(def.create(), init);
    store.set(entity, data);
    this.version++;
    return data;
  }

  get(entity, def) {
    return this.stores.get(def.name)?.get(entity);
  }

  has(entity, def) {
    return this.stores.get(def.name)?.has(entity) ?? false;
  }

  remove(entity, def) {
    if (this.stores.get(def.name)?.delete(entity)) this.version++;
  }

  destroy(entity) {
    if (!this.entities.delete(entity)) return;
    for (const store of this.stores.values()) store.delete(entity);
    this.version++;
  }

  /**
   * 查询同时拥有这些组件的实体。
   * 返回的是缓存数组，调用方只读；结构变化后下一次查询会自动重算。
   */
  query(...defs) {
    const key = defs.map((def) => def.name).join('|');
    const cached = this.queryCache.get(key);
    if (cached?.version === this.version) return cached.result;

    const stores = defs.map((def) => this.stores.get(def.name));
    const result = [];

    if (stores.every(Boolean)) {
      // 从最小的组件表开始求交集，减少遍历量
      let smallest = stores[0];
      for (const store of stores) {
        if (store.size < smallest.size) smallest = store;
      }
      for (const entity of smallest.keys()) {
        if (stores.every((store) => store.has(entity))) result.push(entity);
      }
    }

    this.queryCache.set(key, { version: this.version, result });
    return result;
  }

  // 系统运行中只登记结构变更，flush 时统一执行
  spawn(build) {
    this.commands.push({ type: 'spawn', build });
  }

  deferDestroy(entity) {
    this.commands.push({ type: 'destroy', entity });
  }

  flush() {
    while (this.commands.length) {
      const batch = this.commands;
      this.commands = [];
      for (const command of batch) {
        if (command.type === 'spawn') command.build(this);
        else this.destroy(command.entity);
      }
    }
  }

  /** 重开一局：清空实体、组件、查询缓存和事件，ID 从头开始 */
  reset(seed = this.seed) {
    this.entities.clear();
    this.stores.clear();
    this.queryCache.clear();
    this.commands.length = 0;
    this.events.clear();
    this.version++;
    this.nextEntity = 1;
    this.meta = { score: 0, playerEntity: 0 };
    this.seed = seed;
    this.random = mulberry32(seed);
  }
}
