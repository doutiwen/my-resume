// 分享链接：把文档压缩后编码进 URL hash，预览页解码即可独立渲染
const GZIP_PREFIX = 'gz.';
const RAW_PREFIX = 'raw.';

// 超过这个长度时提示改用导出 HTML，避免链接在聊天工具里被截断
export const MAX_SHARE_TOKEN_LENGTH = 12000;

function bytesToBase64Url(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(value) {
  const normalized = String(value).replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

// 浏览器不支持 CompressionStream 时返回 null，调用方自动降级
async function gzip(bytes) {
  if (typeof CompressionStream !== 'function' || typeof Blob !== 'function') return null;
  try {
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    return null;
  }
}

async function gunzip(bytes) {
  if (typeof DecompressionStream !== 'function' || typeof Blob !== 'function') {
    throw new Error('当前浏览器不支持解压分享链接');
  }
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// 文档 → 可放进 URL hash 的短字符串
export async function encodeShareToken(doc) {
  const bytes = new TextEncoder().encode(JSON.stringify(doc));
  const compressed = await gzip(bytes);
  if (compressed && compressed.length < bytes.length) {
    return `${GZIP_PREFIX}${bytesToBase64Url(compressed)}`;
  }
  return `${RAW_PREFIX}${bytesToBase64Url(bytes)}`;
}

// 分享字符串 → 文档；任何损坏都返回 null，由调用方决定回落策略
export async function decodeShareToken(token) {
  const raw = String(token || '').trim();
  if (!raw) return null;
  try {
    if (raw.startsWith(GZIP_PREFIX)) {
      const bytes = await gunzip(base64UrlToBytes(raw.slice(GZIP_PREFIX.length)));
      return JSON.parse(new TextDecoder().decode(bytes));
    }
    const value = raw.startsWith(RAW_PREFIX) ? raw.slice(RAW_PREFIX.length) : raw;
    return JSON.parse(new TextDecoder().decode(base64UrlToBytes(value)));
  } catch {
    return null;
  }
}

// 生成可直接发送的预览地址
export async function createShareUrl(doc, options = {}) {
  const token = await encodeShareToken(doc);
  const origin =
    options.origin ||
    (typeof window !== 'undefined' && window.location ? window.location.origin : '');
  return {
    token,
    url: `${origin}/lowcodePreview#doc=${token}`,
    tooLong: token.length > MAX_SHARE_TOKEN_LENGTH,
  };
}

// 从当前地址的 hash 里读取分享串
export function readShareToken(locationLike) {
  const location =
    locationLike ||
    (typeof window !== 'undefined' && window.location ? window.location : null);
  if (!location || !location.hash) return '';
  const params = new URLSearchParams(location.hash.replace(/^#/, ''));
  return params.get('doc') || '';
}

// 复制文本：优先 Clipboard API，旧环境回落到临时 textarea
export async function copyText(text) {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return true;
  }
  if (typeof document === 'undefined') return false;
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  const ok = document.execCommand('copy');
  document.body.removeChild(textarea);
  return ok;
}
