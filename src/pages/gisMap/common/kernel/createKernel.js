/**
 * 内核工厂
 * 用注册表而不是写死 if-else：将来若要补一个 ArcGIS 实现做对比，
 * 只需 registerKernel 一行，表现层完全不感知
 */
import { KernelType } from './types.js';
import { createOpenLayersKernel } from './openlayers/index.js';

const REGISTRY = {
  [KernelType.OPENLAYERS]: createOpenLayersKernel,
};

/** 注册内核实现 */
export function registerKernel(type, factory) {
  if (!type || typeof factory !== 'function') {
    throw new Error('注册内核需要类型名与工厂函数');
  }
  REGISTRY[type] = factory;
}

/** 已注册的内核类型 */
export function listKernels() {
  return Object.keys(REGISTRY);
}

/**
 * 创建内核
 * @param {{ kernel?: string, container: HTMLElement, projection?: string, center?: number[], zoom?: number }} options
 */
export function createKernel(options = {}) {
  const type = options.kernel ?? KernelType.OPENLAYERS;
  const factory = REGISTRY[type];
  if (!factory) throw new Error(`未注册的渲染内核: ${type}`);
  return factory(options);
}
