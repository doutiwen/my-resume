// 分享链接回归：编解码往返、非法输入与地址生成
import { describe, expect, it } from 'vitest';
import { createShareUrl, decodeShareToken, encodeShareToken, readShareToken } from '../share';

const doc = {
  id: 'root',
  type: 'LcPage',
  version: 1,
  props: { title: '分享测试' },
  style: { padding: 24 },
  events: [],
  slots: {
    default: [
      {
        id: 't1',
        type: 'LcText',
        version: 1,
        props: { text: '你好，世界' },
        style: {},
        events: [],
      },
    ],
  },
};

describe('分享链接', () => {
  it('文档编码后可以完整还原', async () => {
    const token = await encodeShareToken(doc);
    expect(token).toMatch(/^(gz|raw)\./);
    expect(token).not.toMatch(/[+/=]/);
    await expect(decodeShareToken(token)).resolves.toEqual(doc);
  });

  it('非法链接返回 null，不抛异常', async () => {
    await expect(decodeShareToken('')).resolves.toBeNull();
    await expect(decodeShareToken('raw.%%%')).resolves.toBeNull();
    await expect(decodeShareToken('gz.not-base64')).resolves.toBeNull();
  });

  it('生成预览地址并能从 hash 读回分享串', async () => {
    const result = await createShareUrl(doc, { origin: 'https://example.com' });
    expect(result.url).toBe(`https://example.com/lowcodePreview#doc=${result.token}`);
    expect(readShareToken({ hash: `#doc=${result.token}` })).toBe(result.token);
    expect(readShareToken({ hash: '' })).toBe('');
  });
});
