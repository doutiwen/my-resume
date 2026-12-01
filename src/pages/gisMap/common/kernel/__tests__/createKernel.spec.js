import { describe, it, expect } from 'vitest';
import { createKernel, listKernels, registerKernel } from '../createKernel.js';

describe('W 组：内核工厂', () => {
  it('W1 默认注册了 OpenLayers 实现', () => {
    expect(listKernels()).toContain('openlayers');
  });

  it('W2 未注册的内核类型报错', () => {
    expect(() => createKernel({ kernel: 'arcgis', container: {} })).toThrow(/未注册的渲染内核/);
  });

  it('W3 可以通过注册表插入新实现', () => {
    registerKernel('fake', (options) => ({ type: 'fake', options }));
    const kernel = createKernel({ kernel: 'fake', container: {} });
    expect(kernel.type).toBe('fake');
  });

  it('W4 注册参数不合法时报错', () => {
    expect(() => registerKernel('', () => {})).toThrow(/类型名与工厂函数/);
    expect(() => registerKernel('bad', null)).toThrow(/类型名与工厂函数/);
  });
});
