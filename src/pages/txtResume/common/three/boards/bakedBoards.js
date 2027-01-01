import * as THREE from 'three';

/**
 * 预烘焙牌面贴图加载
 *
 * 牌面文字由构建期静态生成（scripts/resume-world/），运行时只创建
 * THREE.Texture 并贴到平面上，不再做文字测量、断行和字形图集生成。
 */
export function loadBoardTextures(world, onLoad) {
  const textures = new Map();
  const boards = world.assets?.boards ?? {};
  const loader = new THREE.TextureLoader();

  Object.entries(boards).forEach(([key, meta]) => {
    if (!meta?.url) return;
    const texture = loader.load(
      meta.url,
      () => onLoad?.(),
      undefined,
      () => {},
    );
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.magFilter = THREE.LinearFilter;
    textures.set(key, texture);
  });

  return textures;
}

export function createBoardMesh({ texture, width, height }) {
  const material = new THREE.MeshBasicMaterial({
    map: texture ?? null,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
  mesh.frustumCulled = false;
  return mesh;
}
