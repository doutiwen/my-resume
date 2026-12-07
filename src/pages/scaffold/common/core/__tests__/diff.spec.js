import { describe, expect, it } from 'vitest';
import { diffLines, diffProjects } from '../diff.js';

const makeProject = (files) => ({
  nodes: Object.entries(files).map(([path, content]) => ({ path, content, lang: 'ts' })),
});

describe('D 组：变更对比', () => {
  it('D1 行级 diff 能识别新增与删除', () => {
    const ops = diffLines('a\nb\nc', 'a\nc\nd');
    expect(ops.some((op) => op.type === 'del' && op.text === 'b')).toBe(true);
    expect(ops.some((op) => op.type === 'add' && op.text === 'd')).toBe(true);
    expect(ops.filter((op) => op.type === 'same')).toHaveLength(2);
  });

  it('D2 相同内容没有变更', () => {
    const ops = diffLines('a\nb', 'a\nb');
    expect(ops.every((op) => op.type === 'same')).toBe(true);
  });

  it('D3 项目级 diff 区分新增、修改与删除', () => {
    const previous = makeProject({ 'a.ts': '1', 'b.ts': '2', 'c.ts': '3' });
    const next = makeProject({ 'a.ts': '1', 'b.ts': '2 changed', 'd.ts': '4' });
    const result = diffProjects(previous, next);

    expect(result.summary.added).toBe(1);
    expect(result.summary.removed).toBe(1);
    expect(result.summary.modified).toBe(1);
    expect(result.statusMap['d.ts']).toBe('A');
    expect(result.statusMap['b.ts']).toBe('M');
    expect(result.statusMap['c.ts']).toBe('D');
    expect(result.modified[0].hunks.length).toBeGreaterThan(0);
  });

  it('D4 没有上一版时全部视为新增', () => {
    const next = makeProject({ 'a.ts': '1', 'b.ts': '2' });
    const result = diffProjects(null, next);
    expect(result.added).toHaveLength(2);
    expect(result.summary.modified).toBe(0);
  });

  it('D5 hunk 只保留变更附近的三行上下文', () => {
    const oldText = Array.from({ length: 20 }, (_, index) => `line-${index}`).join('\n');
    const newText = oldText.replace('line-10', 'line-10-changed');
    const result = diffProjects(makeProject({ 'a.ts': oldText }), makeProject({ 'a.ts': newText }));
    const hunk = result.modified[0].hunks[0];
    // 三行上下文 + 一行删除 + 一行新增
    expect(hunk.lines.length).toBeLessThanOrEqual(8);
    expect(hunk.lines.some((line) => line.text === 'line-10-changed')).toBe(true);
  });
});
