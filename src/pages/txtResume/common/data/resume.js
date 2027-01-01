/**
 * 运行时简历数据适配层
 *
 * 内容与派生数据由 Vite 插件在 dev/build 时从页面根目录 resume.config.js 预生成，
 * 这里只做图片资源解析与具名导出，供 3D 场景和打印视图共用。
 */
import { resume as generatedResume, world as generatedWorld } from 'virtual:resume-world';
import { assetUrls } from '../../../../generated/txtResume/assets.js';

const localImages = import.meta.glob('../img/*.{png,jpg,jpeg,webp,svg}', {
  eager: true,
  query: '?url',
  import: 'default',
});

function resolveAvatar(avatar) {
  if (!avatar) return '';
  if (/^(https?:|data:|blob:|\/)/.test(avatar)) return avatar;
  return localImages[`../img/${avatar}`] ?? '';
}

export const resume = {
  ...generatedResume,
  basic: {
    ...generatedResume.basic,
    avatar: resolveAvatar(generatedResume.basic.avatar),
  },
};

// 构建期烘焙的牌面 PNG 由 generated/assets.js 作为静态模块导入，这里补上运行时可用的 URL
const boards = {};
Object.entries(generatedWorld.assets?.boards ?? {}).forEach(([key, meta]) => {
  boards[key] = {
    ...meta,
    url: assetUrls[meta.file] ?? '',
  };
});

export const world = {
  ...generatedWorld,
  assets: {
    ...(generatedWorld.assets ?? {}),
    boards,
  },
};
