import { describe, expect, it } from 'vitest';
import { inflateRawSync } from 'node:zlib';
import { buildZip, collectEntries, crc32, toDosDateTime } from '../zip.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

// 测试用 ZIP 解析器：按中央目录读取条目，再回到本地文件头取数据
function readZip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  let eocd = -1;
  for (let index = bytes.length - 22; index >= 0; index -= 1) {
    if (view.getUint32(index, true) === 0x06054b50) {
      eocd = index;
      break;
    }
  }
  if (eocd < 0) throw new Error('找不到 EOCD');

  const count = view.getUint16(eocd + 10, true);
  let pointer = view.getUint32(eocd + 16, true);
  const entries = [];

  for (let index = 0; index < count; index += 1) {
    if (view.getUint32(pointer, true) !== 0x02014b50) throw new Error('中央目录签名错误');
    const flags = view.getUint16(pointer + 8, true);
    const method = view.getUint16(pointer + 10, true);
    const crc = view.getUint32(pointer + 16, true);
    const compressedSize = view.getUint32(pointer + 20, true);
    const size = view.getUint32(pointer + 24, true);
    const nameLength = view.getUint16(pointer + 28, true);
    const extraLength = view.getUint16(pointer + 30, true);
    const commentLength = view.getUint16(pointer + 32, true);
    const external = view.getUint32(pointer + 38, true);
    const localOffset = view.getUint32(pointer + 42, true);

    const name = decoder.decode(bytes.slice(pointer + 46, pointer + 46 + nameLength));
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const data = bytes.slice(dataStart, dataStart + compressedSize);

    entries.push({ name, flags, method, crc, compressedSize, size, external, data });
    pointer += 46 + nameLength + extraLength + commentLength;
  }

  return entries;
}

function contentOf(entry) {
  const raw = entry.method === 8 ? new Uint8Array(inflateRawSync(Buffer.from(entry.data))) : entry.data;
  return decoder.decode(raw);
}

const FIXED_TIME = new Date('2026-01-02T03:04:06');

describe('Z 组：ZIP 写入器', () => {
  it('Z1 CRC32 标准测试向量', () => {
    expect(crc32(encoder.encode('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array(0))).toBe(0);
  });

  it('Z2 STORE 往返：路径排序、UTF-8 标志与内容一致', async () => {
    const bytes = await buildZip(
      [
        { path: 'my-app/src/main.ts', content: "console.log('hello')" },
        { path: 'my-app/README.md', content: '# 标题\n中文内容' },
      ],
      { compress: false, timestamp: FIXED_TIME },
    );

    const entries = readZip(bytes);
    expect(entries.map((entry) => entry.name)).toEqual(['my-app/README.md', 'my-app/src/main.ts']);

    entries.forEach((entry) => {
      expect(entry.method).toBe(0);
      expect(entry.flags & 0x0800).toBe(0x0800);
      expect(crc32(encoder.encode(contentOf(entry)))).toBe(entry.crc);
    });
    expect(contentOf(entries[0])).toContain('中文内容');
  });

  it('Z3 DEFLATE 往返：重复内容会被压缩且可解回', async () => {
    if (typeof CompressionStream === 'undefined') return;

    const content = `export const list = [${Array.from({ length: 200 }, (_, index) => `'item-${index}'`).join(',')}];`;
    const bytes = await buildZip([{ path: 'my-app/data.ts', content }], {
      compress: true,
      timestamp: FIXED_TIME,
    });

    const [entry] = readZip(bytes);
    expect(entry.method).toBe(8);
    expect(entry.compressedSize).toBeLessThan(entry.size);
    expect(contentOf(entry)).toBe(content);
    expect(crc32(encoder.encode(contentOf(entry)))).toBe(entry.crc);
  });

  it('Z4 目录条目以斜杠结尾且带目录权限位', async () => {
    const bytes = await buildZip([{ path: 'my-app/src/assets', type: 'dir', content: '' }], {
      compress: false,
      timestamp: FIXED_TIME,
    });
    const [entry] = readZip(bytes);
    expect(entry.name).toBe('my-app/src/assets/');
    expect(entry.size).toBe(0);
    expect(entry.external >>> 16).toBe(0o040755);
  });

  it('Z5 GitHub 钩子保留可执行权限，普通文件为 0644', async () => {
    const project = {
      displayName: 'my-app',
      nodes: [
        { path: '.husky/pre-commit', content: 'npx lint-staged' },
        { path: 'src/main.ts', content: 'export {};' },
      ],
      dirs: [],
    };
    const entries = collectEntries(project);
    expect(entries[0].path).toBe('my-app/');
    expect(entries.find((entry) => entry.path.endsWith('.husky/pre-commit')).mode).toBe(0o100755);
    expect(entries.find((entry) => entry.path.endsWith('src/main.ts')).mode).toBe(0o100644);

    const bytes = await buildZip(entries, { compress: false, timestamp: FIXED_TIME });
    const parsed = readZip(bytes);
    expect(parsed.find((entry) => entry.name.endsWith('.husky/pre-commit')).external >>> 16).toBe(0o100755);
  });

  it('Z6 空目录会被显式写入压缩包', () => {
    const project = {
      displayName: 'my-app',
      nodes: [],
      dirs: [{ path: 'src/assets', files: [] }],
    };
    const entries = collectEntries(project);
    expect(entries.some((entry) => entry.type === 'dir' && entry.path === 'my-app/src/assets/')).toBe(true);
  });

  it('Z7 同一时间戳与同一内容，输出逐字节一致', async () => {
    const entries = [
      { path: 'my-app/a.ts', content: 'a' },
      { path: 'my-app/b.ts', content: 'b' },
    ];
    const first = await buildZip(entries, { compress: false, timestamp: FIXED_TIME });
    const second = await buildZip([...entries].reverse(), { compress: false, timestamp: FIXED_TIME });
    expect(first).toEqual(second);
  });

  it('Z8 DOS 时间按 1980 偏移与 2 秒精度编码', () => {
    const { time, day } = toDosDateTime(FIXED_TIME);
    expect(time).toBe((3 << 11) | (4 << 5) | 3);
    expect(day).toBe(((2026 - 1980) << 9) | (1 << 5) | 2);
  });

  it('Z9 没有 CompressionStream 时回退 STORE', async () => {
    const original = globalThis.CompressionStream;
    // 模拟旧浏览器：删除全局压缩能力
    delete globalThis.CompressionStream;

    try {
      const bytes = await buildZip(
        [{ path: 'my-app/long.txt', content: 'repeat-'.repeat(100) }],
        { compress: true, timestamp: FIXED_TIME },
      );
      const [entry] = readZip(bytes);
      expect(entry.method).toBe(0);
      expect(contentOf(entry)).toBe('repeat-'.repeat(100));
    } finally {
      globalThis.CompressionStream = original;
    }
  });
});
