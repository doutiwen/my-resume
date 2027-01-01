/**
 * 低模几何与值噪声公共工具
 */

// 值噪声：低模地形需要一点无规律的起伏，纯正弦会显得像波浪布
export function hash2(x, y) {
  const value = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

export function noise2(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return (a * (1 - ux) + b * ux) * (1 - uy) + (c * (1 - ux) + d * ux) * uy;
}

/**
 * 转成「硬边」几何：MeshToonMaterial 不支持 flatShading，
 * 想要低模的块面感只能拆成非索引几何再按面重算法线。
 */
export function toFaceted(geometry) {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  flat.computeVertexNormals();
  geometry.dispose();
  return flat;
}
