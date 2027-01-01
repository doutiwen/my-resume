import * as THREE from 'three';
import { BOARD_KEY } from '../../contracts/boardKeys';
import { ACTION } from '../../contracts/interactionActions';

/**
 * 站台信息牌（构建期预烘焙版）
 *
 * 每段经历对应的文字牌面已在构建期渲染为静态 PNG；本站牌维护一块单位平面，
 * 切站时替换贴图、按牌面规格缩放，并为项目链接生成透明点击区域。
 */
export function createStationBoard({ textures, boards }) {
  const group = new THREE.Group();
  const geometry = new THREE.PlaneGeometry(1, 1);
  const material = new THREE.MeshBasicMaterial({
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  group.add(mesh);

  const linkHits = [];

  const clearLinkHits = () => {
    linkHits.forEach((hit) => {
      group.remove(hit);
      hit.geometry.dispose();
      hit.material.dispose();
    });
    linkHits.length = 0;
  };

  const setData = (entry) => {
    const key = BOARD_KEY.station(entry.id);
    const meta = boards?.[key];
    material.map = textures.get(key) ?? null;
    material.needsUpdate = true;
    if (meta?.widthWorld && meta?.heightWorld) {
      mesh.scale.set(meta.widthWorld, meta.heightWorld, 1);
    }

    clearLinkHits();
    (meta?.links ?? []).forEach((link) => {
      const hitMaterial = new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      hitMaterial.colorWrite = false;
      const hit = new THREE.Mesh(
        new THREE.PlaneGeometry(link.width, link.height),
        hitMaterial,
      );
      hit.position.set(link.x, link.y, 0.01);
      hit.frustumCulled = false;
      hit.userData.action = ACTION.openLink;
      hit.userData.url = link.url;
      group.add(hit);
      linkHits.push(hit);
    });
  };

  return {
    group,
    setData,
    dispose() {
      clearLinkHits();
      geometry.dispose();
      material.dispose();
    },
  };
}
