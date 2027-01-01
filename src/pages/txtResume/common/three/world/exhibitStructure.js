import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/**
 * 站台 / 功能区通用的低模结构构建器
 *
 * 全部由「站台板 + 石脚立柱门架 + 铜边牌框」组成，差异通过参数与牌框样式预设控制；
 * 传入的 add(geometry, material, position, options) 与各区域既有挂载方式保持一致。
 */

const FRAME_STYLES = {
  standard: {
    framePadX: 0.34,
    framePadY: 0.12,
    panelPadX: 0.2,
    panelPadY: 0,
    topStripPad: 0.38,
    topStripOffset: 0.08,
    boltInset: 0.15,
    boltHeight: 0.16,
    boltYOffset: 0.09,
    hangerInset: 0.28,
  },
  entry: {
    framePadX: 0.18,
    framePadY: 0.16,
    panelPadX: 0.04,
    panelPadY: 0.02,
    topStripPad: 0.22,
    topStripOffset: 0.085,
    rodsInset: 0.32,
    rodsHeight: 0.18,
    rodsYOffset: 0.16,
  },
  terminal: {
    framePadX: 0.18,
    framePadY: 0.16,
    panelPadX: 0.04,
    panelPadY: 0.02,
  },
};

export function addPlatform(add, { plank, woodDark }, { length }) {
  add(new RoundedBoxGeometry(1.72, 0.26, length, 2, 0.05), plank, [1.3, 0.06, 0], {
    receive: true,
  });
  add(new THREE.BoxGeometry(0.07, 0.13, length), woodDark, [0.45, 0.05, 0], { cast: false });
  [-length / 2 + 0.1, length / 2 - 0.1].forEach((z) => {
    add(new THREE.BoxGeometry(1.72, 0.06, 0.1), woodDark, [1.3, 0.06, z], { cast: false });
  });
}

export function addBoardFrame(
  add,
  { copper, panelMaterial },
  { boardWidth, boardHeight, boardY, beamY, style = 'standard' },
) {
  const preset = FRAME_STYLES[style] ?? FRAME_STYLES.standard;
  const frameHeight = boardHeight + preset.framePadY;
  const frameWidth = boardWidth + preset.framePadX;
  const frameTop = boardY + frameHeight / 2;

  add(new RoundedBoxGeometry(0.08, frameHeight, frameWidth, 2, 0.03), copper, [
    0,
    boardY,
    0,
  ]);
  add(
    new RoundedBoxGeometry(
      0.12,
      boardHeight + preset.panelPadY,
      boardWidth + preset.panelPadX,
      2,
      0.02,
    ),
    panelMaterial,
    [0.03, boardY, 0],
  );

  if (preset.topStripPad) {
    add(
      new THREE.BoxGeometry(0.12, 0.05, boardWidth + preset.topStripPad),
      copper,
      [0.01, boardY + boardHeight / 2 + preset.topStripOffset, 0],
      { cast: false },
    );
  }

  if (preset.boltHeight) {
    [-(boardWidth / 2 - preset.boltInset), boardWidth / 2 - preset.boltInset].forEach((z) => {
      add(
        new THREE.CylinderGeometry(0.018, 0.018, preset.boltHeight, 6),
        copper,
        [0, boardY + boardHeight / 2 + preset.boltYOffset, z],
        { cast: false },
      );
    });
  }

  // 入口牌：两根较粗吊杆连接牌顶与横梁
  if (preset.rodsHeight) {
    [-1, 1].forEach((sign) => {
      add(
        new THREE.CylinderGeometry(0.018, 0.018, preset.rodsHeight, 6),
        copper,
        [0, boardY + boardHeight / 2 + preset.rodsYOffset, sign * (boardWidth / 2 - preset.rodsInset)],
        { cast: false },
      );
    });
  }

  // 标准牌框：从牌框顶到横梁底补两根吊杆
  if (preset.hangerInset !== undefined && beamY !== undefined) {
    const hangHeight = Math.max(0.08, beamY - 0.14 - frameTop + 0.04);
    [-1, 1].forEach((sign) => {
      add(
        new THREE.CylinderGeometry(0.018, 0.018, hangHeight, 6),
        copper,
        [0, frameTop + hangHeight / 2, sign * (boardWidth / 2 - preset.hangerInset)],
        { cast: false },
      );
    });
  }
}

export function addGantry(
  add,
  { woodDark, stone, copper, glow },
  {
    beamY,
    beamLength = 4.4,
    beamX = 0.5,
    beamHeight = 0.28,
    postTopOffset = 0.25,
    braceFromY = 2.33,
    braceToX = -0.48,
    braceDrop = 0.13,
    lanternY = null,
  },
) {
  add(new RoundedBoxGeometry(0.62, 0.3, 0.62, 2, 0.05), stone, [-1.5, 0.15, 0], {
    receive: true,
  });

  const postBottom = 0.2;
  const postTop = beamY + postTopOffset;
  const postHeight = postTop - postBottom;
  add(new THREE.CylinderGeometry(0.15, 0.19, postHeight, 8), woodDark, [
    -1.5,
    postBottom + postHeight / 2,
    0,
  ]);
  add(new THREE.CylinderGeometry(0.2, 0.2, 0.1, 8), copper, [-1.5, beamY + 0.02, 0], {
    cast: false,
  });

  add(new RoundedBoxGeometry(beamLength, beamHeight, 0.3, 2, 0.06), woodDark, [
    beamX,
    beamY,
    0,
  ]);
  const capOffset = beamLength / 2 - 0.06;
  [beamX - capOffset, beamX + capOffset].forEach((x) => {
    add(new THREE.BoxGeometry(0.14, beamHeight + 0.02, 0.34), copper, [x, beamY, 0], {
      cast: false,
    });
  });

  const braceFrom = new THREE.Vector3(-1.5, braceFromY, 0);
  const braceTo = new THREE.Vector3(braceToX, beamY - braceDrop, 0);
  const braceDir = braceTo.clone().sub(braceFrom);
  const brace = add(
    new THREE.CylinderGeometry(0.055, 0.055, braceDir.length(), 6),
    woodDark,
    [(braceFrom.x + braceTo.x) / 2, (braceFrom.y + braceTo.y) / 2, 0],
  );
  brace.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), braceDir.normalize());

  if (lanternY !== null) {
    add(new THREE.CylinderGeometry(0.13, 0.13, 0.07, 8), copper, [-1.5, lanternY, 0], {
      cast: false,
    });
    add(new THREE.SphereGeometry(0.12, 10, 8), glow, [-1.5, lanternY - 0.12, 0], {
      cast: false,
    });
  }
}

/**
 * 一次性搭出底台、牌框与门架；牌面文字贴图与点击区域由调用方挂载。
 * 未显式指定 beamY 时按牌面高度推导并保证不低于 3.2。
 */
export function addExhibitStructure(
  add,
  materials,
  {
    platformLength,
    boardWidth,
    boardHeight,
    boardY,
    frameStyle = 'standard',
    beamY,
    beamLength = 4.4,
    beamX = 0.5,
    beamHeight = 0.28,
    postTopOffset = 0.25,
    braceFromY = 2.33,
    braceToX = -0.48,
    braceDrop = 0.13,
    lanternY = null,
  },
) {
  const preset = FRAME_STYLES[frameStyle] ?? FRAME_STYLES.standard;
  const frameTop = boardY + (boardHeight + preset.framePadY) / 2;
  const resolvedBeamY = beamY ?? Math.max(frameTop + 0.22, 3.2);

  addPlatform(add, materials, { length: platformLength });
  addBoardFrame(add, materials, {
    boardWidth,
    boardHeight,
    boardY,
    beamY: resolvedBeamY,
    style: frameStyle,
  });
  addGantry(add, materials, {
    beamY: resolvedBeamY,
    beamLength,
    beamX,
    beamHeight,
    postTopOffset,
    braceFromY,
    braceToX,
    braceDrop,
    lanternY,
  });

  return { beamY: resolvedBeamY, frameTop };
}
