// 贴图预加载与缓存
//
// 知识点：
// 1. TextureLoader.loadAsync 返回 Promise，配合 Promise.all 并行加载，比串行快很多。
// 2. colorSpace：颜色贴图（baseColor/map）要设为 SRGBColorSpace，
//    渲染器才能把 sRGB 值解码到线性工作空间；法线/粗糙度这类数据贴图则应保持 NoColorSpace。
// 3. anisotropy：各向异性过滤，斜视球面时能显著减少贴图模糊，取值一般不超过 8~16。
// 4. 单张失败不能拖垮整页：这里用 null 兜底，材质层会退回纯色。
import { TextureLoader, SRGBColorSpace } from 'three/webgpu';

/**
 * 并行加载一组贴图
 * @param {Record<string, string>} files 键名 -> 文件名
 * @param {{ base?: string, maxAnisotropy?: number, onProgress?: (ratio: number) => void }} options
 * @returns {Promise<Record<string, import('three/webgpu').Texture | null>>}
 */
export async function loadTextures(files, options = {}) {
  const { base = '/', maxAnisotropy = 8, onProgress } = options;
  const loader = new TextureLoader();
  const entries = Object.entries(files);
  const textures = {};
  let loaded = 0;

  await Promise.all(
    entries.map(async ([key, file]) => {
      try {
        const texture = await loader.loadAsync(base + file);
        // 颜色贴图按 sRGB 解码，保证与色调映射配合正确
        texture.colorSpace = SRGBColorSpace;
        texture.anisotropy = maxAnisotropy;
        textures[key] = texture;
      } catch (error) {
        console.warn(`[solar] 贴图加载失败：${file}`, error);
        textures[key] = null;
      } finally {
        loaded += 1;
        onProgress?.(loaded / entries.length);
      }
    })
  );

  return textures;
}
