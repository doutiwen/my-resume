import { describe, it, expect } from 'vitest';
import { isLowEndDevice, supportsWebGL2 } from '../deviceCapability.js';

describe('设备组：设备能力检测', () => {
  it('能力1 WebGL2 检测覆盖支持、不支持与异常情况', () => {
    const supportedDoc = { createElement: () => ({ getContext: (type) => (type === 'webgl2' ? {} : null) }) };
    const unsupportedDoc = { createElement: () => ({ getContext: () => null }) };
    const brokenDoc = { createElement: () => { throw new Error('boom'); } };

    expect(supportsWebGL2(supportedDoc)).toBe(true);
    expect(supportsWebGL2(unsupportedDoc)).toBe(false);
    expect(supportsWebGL2(brokenDoc)).toBe(false);
    // 无 document 的环境（如单测 node）默认不阻断
    expect(supportsWebGL2(null)).toBe(true);
  });

  it('能力2 低端设备按内存与核心数粗略判断，正常设备返回 false', () => {
    expect(isLowEndDevice({ deviceMemory: 4, hardwareConcurrency: 8 })).toBe(true);
    expect(isLowEndDevice({ deviceMemory: 8, hardwareConcurrency: 2 })).toBe(true);
    expect(isLowEndDevice({ deviceMemory: 8, hardwareConcurrency: 8 })).toBe(false);
    expect(isLowEndDevice({})).toBe(false);
    expect(isLowEndDevice(null)).toBe(false);
  });
});
