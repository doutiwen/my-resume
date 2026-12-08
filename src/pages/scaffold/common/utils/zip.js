// 纯前端 ZIP 写入器
// 只实现本页需要的能力：STORE / DEFLATE、UTF-8 文件名、Unix 权限位、目录条目。
// 不支持加密与 ZIP64；当前产物在几百 KB 量级，距离 4GB 上限很远。
// 该模块不依赖 DOM，可以直接在 Node 里做单测。

const LOCAL_HEADER_SIGNATURE = 0x04034b50;
const CENTRAL_HEADER_SIGNATURE = 0x02014b50;
const EOCD_SIGNATURE = 0x06054b50;
// 通用标志位第 11 位：文件名为 UTF-8
const FLAG_UTF8 = 0x0800;

const textEncoder = new TextEncoder();

// CRC32 查表：ZIP 的校验值针对未压缩数据计算
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let index = 0; index < 256; index += 1) {
    let value = index;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[index] = value >>> 0;
  }
  return table;
})();

export function crc32(bytes) {
  let crc = 0xffffffff;
  for (let index = 0; index < bytes.length; index += 1) {
    crc = CRC_TABLE[(crc ^ bytes[index]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

// DOS 时间：年份从 1980 起算，秒只保留 2 秒精度
export function toDosDateTime(timestamp) {
  const date = timestamp instanceof Date ? timestamp : new Date(timestamp);
  const year = Math.max(1980, date.getFullYear());
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  const day = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  return { time, day };
}

// 浏览器原生的 raw deflate：不可用时返回 null，由调用方回退 STORE
async function deflateRaw(bytes) {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    const buffer = await new Response(stream).arrayBuffer();
    return new Uint8Array(buffer);
  } catch (error) {
    return null;
  }
}

function makeLocalHeader({ nameBytes, method, time, day, crc, compressedSize, size }) {
  const header = new Uint8Array(30 + nameBytes.length);
  const view = new DataView(header.buffer);
  view.setUint32(0, LOCAL_HEADER_SIGNATURE, true);
  view.setUint16(4, 20, true); // 解压所需版本 2.0
  view.setUint16(6, FLAG_UTF8, true);
  view.setUint16(8, method, true);
  view.setUint16(10, time, true);
  view.setUint16(12, day, true);
  view.setUint32(14, crc, true);
  view.setUint32(18, compressedSize, true);
  view.setUint32(22, size, true);
  view.setUint16(26, nameBytes.length, true);
  view.setUint16(28, 0, true); // 扩展字段长度
  header.set(nameBytes, 30);
  return header;
}

function makeCentralHeader({
  nameBytes,
  method,
  time,
  day,
  crc,
  compressedSize,
  size,
  offset,
  mode,
}) {
  const header = new Uint8Array(46 + nameBytes.length);
  const view = new DataView(header.buffer);
  view.setUint32(0, CENTRAL_HEADER_SIGNATURE, true);
  view.setUint16(4, (3 << 8) | 20, true); // 由 Unix 生成
  view.setUint16(6, 20, true);
  view.setUint16(8, FLAG_UTF8, true);
  view.setUint16(10, method, true);
  view.setUint16(12, time, true);
  view.setUint16(14, day, true);
  view.setUint32(16, crc, true);
  view.setUint32(20, compressedSize, true);
  view.setUint32(24, size, true);
  view.setUint16(28, nameBytes.length, true);
  view.setUint16(30, 0, true); // 扩展字段
  view.setUint16(32, 0, true); // 注释
  view.setUint16(34, 0, true); // 起始磁盘
  view.setUint16(36, 0, true); // 内部属性
  view.setUint32(38, (mode << 16) >>> 0, true); // 外部属性：Unix 权限位
  view.setUint32(42, offset, true);
  header.set(nameBytes, 46);
  return header;
}

function makeEndOfCentralDirectory(entryCount, directorySize, directoryOffset) {
  const header = new Uint8Array(22);
  const view = new DataView(header.buffer);
  view.setUint32(0, EOCD_SIGNATURE, true);
  view.setUint16(4, 0, true); // 当前磁盘
  view.setUint16(6, 0, true); // 中央目录所在磁盘
  view.setUint16(8, entryCount, true);
  view.setUint16(10, entryCount, true);
  view.setUint32(12, directorySize, true);
  view.setUint32(16, directoryOffset, true);
  view.setUint16(20, 0, true); // 注释长度
  return header;
}

function concat(parts) {
  const total = parts.reduce((sum, part) => sum + part.length, 0);
  const result = new Uint8Array(total);
  let offset = 0;
  parts.forEach((part) => {
    result.set(part, offset);
    offset += part.length;
  });
  return result;
}

/**
 * 生成 ZIP 字节
 * @param {Array<{path: string, content?: string, mode?: number, type?: 'file'|'dir'}>} entries
 * @param {{compress?: boolean, timestamp?: Date|number}} options
 * @returns {Promise<Uint8Array>}
 */
export async function buildZip(entries, options = {}) {
  const { compress = true, timestamp = Date.now() } = options;
  const { time, day } = toDosDateTime(timestamp);

  // 排序保证同一份配置每次打包结果一致
  const sorted = [...entries].sort((a, b) => a.path.localeCompare(b.path));
  const parts = [];
  const centralHeaders = [];
  let offset = 0;

  for (const entry of sorted) {
    const isDir = entry.type === 'dir';
    const path = isDir && !entry.path.endsWith('/') ? `${entry.path}/` : entry.path;
    const nameBytes = textEncoder.encode(path);
    const contentBytes = isDir ? new Uint8Array(0) : textEncoder.encode(String(entry.content ?? ''));

    let method = 0;
    let payload = contentBytes;
    if (compress && !isDir && contentBytes.length > 0) {
      const deflated = await deflateRaw(contentBytes);
      // 压不小就保留 STORE，避免小文件越压越大
      if (deflated && deflated.length < contentBytes.length) {
        method = 8;
        payload = deflated;
      }
    }

    const crc = isDir ? 0 : crc32(contentBytes);
    const mode = entry.mode ?? (isDir ? 0o040755 : 0o100644);
    const localHeader = makeLocalHeader({
      nameBytes,
      method,
      time,
      day,
      crc,
      compressedSize: payload.length,
      size: contentBytes.length,
    });

    parts.push(localHeader, payload);
    centralHeaders.push({
      nameBytes,
      method,
      time,
      day,
      crc,
      compressedSize: payload.length,
      size: contentBytes.length,
      offset,
      mode,
    });
    offset += localHeader.length + payload.length;
  }

  const directoryOffset = offset;
  centralHeaders.forEach((header) => {
    const central = makeCentralHeader(header);
    parts.push(central);
    offset += central.length;
  });
  const directorySize = offset - directoryOffset;

  parts.push(makeEndOfCentralDirectory(sorted.length, directorySize, directoryOffset));
  return concat(parts);
}

// 需要保留可执行权限的文件（Git 钩子）
const EXECUTABLE_PATHS = new Set(['.husky/pre-commit', '.husky/commit-msg']);

/**
 * 把项目节点转成 ZIP 条目，压缩包内保留一层项目根目录
 * @param {object} project composeProject 的结果
 * @param {{rootName?: string}} options
 */
export function collectEntries(project, options = {}) {
  const rootName = String(options.rootName || project.displayName || 'my-app').replace(/\/+$/, '');
  const entries = [
    {
      path: `${rootName}/`,
      content: '',
      type: 'dir',
      mode: 0o040755,
    },
  ];

  project.nodes
    .filter((node) => node.type !== 'dir')
    .forEach((node) => {
      entries.push({
        path: `${rootName}/${node.path}`,
        content: node.content ?? '',
        mode: EXECUTABLE_PATHS.has(node.path) ? 0o100755 : 0o100644,
      });
    });

  // 空目录必须显式写入条目，否则解压后不会出现
  (project.dirs || []).forEach((dir) => {
    if (dir.files && dir.files.length === 0) {
      entries.push({
        path: `${rootName}/${dir.path}/`,
        content: '',
        type: 'dir',
        mode: 0o040755,
      });
    }
  });

  return entries;
}
