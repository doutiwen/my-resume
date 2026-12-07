import { describe, expect, it } from 'vitest';
import { buildTree, findNode, flattenDirs } from '../tree.js';

const nodes = [
  { path: 'package.json', purpose: '项目清单', lang: 'json', content: '{}' },
  { path: 'src/main.ts', purpose: '入口', lang: 'ts', content: '' },
  { path: 'src/components/App.vue', purpose: '组件', lang: 'vue', content: '' },
  { path: 'src/router/index.ts', purpose: '路由', lang: 'ts', content: '' },
];

describe('T 组：目录树', () => {
  it('T1 路径能还原成树，根节点使用项目名', () => {
    const tree = buildTree(nodes, 'my-app');
    expect(tree.name).toBe('my-app');
    expect(tree.children.map((child) => child.name)).toContain('src');
    expect(tree.children.some((child) => child.name === 'package.json')).toBe(true);
  });

  it('T2 目录优先排序，源码目录在隐藏目录之前', () => {
    const tree = buildTree([...nodes, { path: '.github/workflows/ci.yml', purpose: 'CI', lang: 'yaml', content: '' }], 'my-app');
    const names = tree.children.map((child) => child.name);
    expect(names.indexOf('src')).toBeLessThan(names.indexOf('.github'));
  });

  it('T3 目录自动获得职责说明', () => {
    const tree = buildTree(nodes, 'my-app');
    const src = findNode(tree, 'src');
    const router = findNode(tree, 'src/router');
    expect(src.purpose).toContain('源码');
    expect(router.purpose).toContain('路由');
  });

  it('T4 拍平目录后每项都带文件列表', () => {
    const tree = buildTree(nodes, 'my-app');
    const dirs = flattenDirs(tree);
    const src = dirs.find((item) => item.path === 'src');
    expect(src.files.length).toBeGreaterThan(0);
    expect(dirs.some((item) => item.path === 'src/router')).toBe(true);
  });

  it('T5 查找不存在的路径返回 null', () => {
    const tree = buildTree(nodes, 'my-app');
    expect(findNode(tree, 'src/not-exist')).toBe(null);
  });
});
