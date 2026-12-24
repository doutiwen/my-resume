// 持久化回归：自动保存回读、版本快照的上限、排序与删除
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import pageManifest from '../../widgets/builtin/lc-page/manifest';
import {
  listSnapshots,
  loadDocument,
  removeSnapshot,
  saveDocument,
  saveSnapshot,
  SNAPSHOT_LIMIT,
} from '../persistence';

function createStorage() {
  const map = new Map();
  return {
    getItem: (key) => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: (key) => map.delete(key),
    clear: () => map.clear(),
  };
}

function makeDoc(title) {
  return {
    id: 'root',
    type: 'LcPage',
    version: 1,
    props: { title },
    style: {},
    events: [],
    slots: { default: [] },
  };
}

const registry = {
  get: (type) => (type === 'LcPage' ? pageManifest : null),
};

beforeEach(() => {
  vi.stubGlobal('localStorage', createStorage());
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('文档自动保存', () => {
  it('保存后可以回读并通过校验', () => {
    saveDocument(makeDoc('自动保存'));
    expect(loadDocument(registry)?.props.title).toBe('自动保存');
  });
});

describe('版本快照', () => {
  it('保存后按时间倒序读取', () => {
    const first = saveSnapshot(makeDoc('A'), '版本 A');
    const second = saveSnapshot(makeDoc('B'), '版本 B');

    const list = listSnapshots();
    expect(list.map((item) => item.name)).toEqual(['版本 B', '版本 A']);
    expect(list[0].id).toBe(second.id);
    expect(list[1].id).toBe(first.id);
    expect(list[0].doc.props.title).toBe('B');
  });

  it('超过上限时淘汰最旧的一条', () => {
    for (let index = 0; index < SNAPSHOT_LIMIT + 2; index += 1) {
      saveSnapshot(makeDoc(`P${index}`), `版本 ${index}`);
    }
    const list = listSnapshots();
    expect(list).toHaveLength(SNAPSHOT_LIMIT);
    expect(list[0].name).toBe(`版本 ${SNAPSHOT_LIMIT + 1}`);
    expect(list.some((item) => item.name === '版本 0')).toBe(false);
  });

  it('可以删除指定版本', () => {
    const entry = saveSnapshot(makeDoc('A'), '待删除');
    removeSnapshot(entry.id);
    expect(listSnapshots()).toEqual([]);
  });

  it('存储空间不足时给出可读错误', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => null,
      setItem: () => {
        throw new Error('quota');
      },
      removeItem: () => {},
      clear: () => {},
    });
    expect(() => saveSnapshot(makeDoc('A'), '失败')).toThrow('本地存储空间不足');
  });
});
