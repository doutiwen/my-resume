import * as THREE from 'three';
import { DEFAULT_FONT, createGlyphAtlas } from './glyphAtlas';
import { createSdfText } from './sdfText';
import { createTextureText } from './textureText';
import { wrapText } from './wrapText';

/**
 * 站台信息牌（0C）
 *
 * 按 0B 的实测结论分工：
 * - 短标签（站号、职位、时间、公司）走 SDF：字符集小且固定，推近推远都清晰；
 * - 正文（成果条目）走 canvas 贴图：排版复杂、字数多，按「到站机位」的屏幕密度烘焙即可，
 *   实测在这个密度下与 SDF 肉眼难分，但显存与构建成本低得多。
 *
 * 数据直接来自 resume.js 的 timeline 条目，换站只需 setData，不需要改几何。
 * 牌面本身（木板、铜边）由场景提供，这个模块只负责文字层，方便以后换载体。
 */

const TEXT_COLOR = '#F7EBD6';
const MUTED_COLOR = '#C4B096';
const DIVIDER_COLOR = '#7A5B3A';

/**
 * 纹理密度：按到站机位的屏幕像素反推，避免凭手感定 640 这类魔数
 * @param {{ distance: number, fov: number, screenHeight: number, margin?: number }} options
 * @returns {number} 每世界单位需要多少纹理像素
 */
export function computeTexelsPerUnit({ distance, fov, screenHeight, margin = 1.15 }) {
  const visibleHeight = 2 * distance * Math.tan((fov * Math.PI) / 360);
  return Math.max(64, Math.round((screenHeight / visibleHeight) * margin));
}

/**
 * 把正文按可用高度自动选字号：从大到小试，直到行数塞得下
 */
function fitBulletLines(bullets, { width, height, texelsPerUnit, fontFamily }) {
  const context = document.createElement('canvas').getContext('2d');
  const maxWidthPx = width * texelsPerUnit;

  for (let fontSize = 0.058; fontSize >= 0.036; fontSize -= 0.003) {
    context.font = `${fontSize * texelsPerUnit}px ${fontFamily}`;
    const lines = [];
    bullets.forEach((text) => {
      lines.push(...wrapText(`· ${text}`, maxWidthPx, (str) => context.measureText(str).width));
    });

    const maxLines = Math.floor(height / (1.5 * fontSize));
    if (lines.length <= maxLines) return { fontSize, lines };
  }

  return { fontSize: 0.036, lines: bullets.slice(0, 2) };
}

/**
 * 非当前站的廉价标签：所有站共用一张小图集（只有数字与点）
 * 只画「站号 + 起始年月」，让总览里也能读出每块牌是哪一站，显存占用可忽略。
 */
export function createLabelAtlas(entries) {
  const text = entries
    .map((entry, index) => `${String(index + 1).padStart(2, '0')}${entry.start}`)
    .join('');
  return createGlyphAtlas({ text });
}

/**
 * 单站的小标签：站号在上、起始年月在下，居中贴在牌面上
 * @param {{ entry: object, index: number, atlas: object }} options
 * @returns {THREE.Group}
 */
export function createMiniLabel({ entry, index, atlas }) {
  const group = new THREE.Group();
  const code = String(index + 1).padStart(2, '0');

  // 总览距离下牌面只有几十像素，字号必须明显大于「正常比例」才读得出站号
  const codeMesh = createSdfText({
    text: code,
    atlas,
    fontSizeWorld: 0.36,
    maxWidth: 1.6,
    color: TEXT_COLOR,
    outlineColor: '#0F0A06',
    outlineWidth: 0.08,
    align: 'center',
  });
  codeMesh.position.set(0, 0.14, 0.002);
  group.add(codeMesh);

  const yearMesh = createSdfText({
    text: entry.start,
    atlas,
    fontSizeWorld: 0.115,
    maxWidth: 1.6,
    color: MUTED_COLOR,
    outlineColor: '#0F0A06',
    outlineWidth: 0.08,
    align: 'center',
  });
  yearMesh.position.set(0, -0.2, 0.002);
  group.add(yearMesh);

  return group;
}

/**
 * 创建并维护一块站台信息牌的文字层
 * @param {object} options
 * @param {number} options.width 可用宽度（世界单位）
 * @param {number} options.height 可用高度（世界单位）
 * @param {number} options.texelsPerUnit 正文字体密度
 * @param {string} [options.fontFamily]
 * @returns {{ group: THREE.Group, setData: (entry: object, index: number) => void, dispose: () => void }}
 */
export function createStationBoard(options) {
  const {
    width = 2.1,
    height = 0.94,
    texelsPerUnit = 440,
    fontFamily = DEFAULT_FONT,
  } = options;

  const group = new THREE.Group();
  // 每次重建前先释放上一站的字形图集与材质，避免切站时显存线性增长
  let disposables = [];

  const clear = () => {
    disposables.forEach((item) => item.dispose?.());
    disposables = [];
    while (group.children.length) {
      const child = group.children.pop();
      child.geometry?.dispose?.();
      if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose?.());
      else child.material?.dispose?.();
    }
  };

  const setData = (entry, index = 0) => {
    clear();
    if (!entry) return;

    const padding = 0.05;
    const top = height / 2 - padding;
    const code = String(index + 1).padStart(2, '0');
    const period = `${entry.start} — ${entry.end ?? '至今'}`;

    // ---------- 短标签：SDF ----------
    const headline = `${code}  ${entry.title}`;
    const subline = `${period}  ·  ${entry.org}`;
    const atlas = createGlyphAtlas({ text: `${headline}${subline}` });
    disposables.push(atlas);

    const headlineMesh = createSdfText({
      text: headline,
      atlas,
      fontSizeWorld: 0.115,
      maxWidth: width,
      lineHeight: 1.2,
      color: TEXT_COLOR,
      outlineColor: '#0F0A06',
      outlineWidth: 0.1,
      align: 'left',
    });
    headlineMesh.position.set(-width / 2, top - 0.1, 0.002);
    group.add(headlineMesh);

    const sublineMesh = createSdfText({
      text: subline,
      atlas,
      fontSizeWorld: 0.06,
      maxWidth: width,
      lineHeight: 1.2,
      color: MUTED_COLOR,
      outlineColor: '#0F0A06',
      outlineWidth: 0.08,
      align: 'left',
    });
    sublineMesh.position.set(-width / 2, top - 0.25, 0.002);
    group.add(sublineMesh);

    // 分隔线：细铜条，把「标签」与「正文」在视觉上分开
    const divider = new THREE.Mesh(
      new THREE.BoxGeometry(width, 0.008, 0.004),
      new THREE.MeshBasicMaterial({ color: DIVIDER_COLOR }),
    );
    divider.position.set(0, top - 0.34, 0.002);
    group.add(divider);
    disposables.push(divider.material);

    // ---------- 正文：贴图 ----------
    const bodyTop = top - 0.4;
    const bodyBottom = -height / 2 + padding;
    const bodyHeight = Math.max(0.16, bodyTop - bodyBottom);
    const bullets = (entry.bullets ?? []).map((bullet) => bullet.text);
    const { fontSize, lines } = fitBulletLines(bullets, {
      width: width - 0.02,
      height: bodyHeight,
      texelsPerUnit,
      fontFamily,
    });

    // 正文按行数收缩高度并贴着分隔线向下排，单条成果的站才不会浮在牌面中间
    const usedHeight = Math.min(bodyHeight, lines.length * 1.5 * fontSize * 1.12 + 0.02);

    const bodyMesh = createTextureText({
      text: lines.join('\n'),
      lines,
      width: width - 0.02,
      height: usedHeight,
      fontSizeWorld: fontSize,
      lineHeight: 1.5,
      color: '#F2E4CC',
      texelsPerUnit,
      fontFamily,
      align: 'left',
      padding: 0.008,
    });
    bodyMesh.position.set(0, bodyTop - usedHeight / 2, 0.002);
    group.add(bodyMesh);
    disposables.push(bodyMesh.material.map, bodyMesh.material);
  };

  return {
    group,
    setData,
    dispose() {
      clear();
    },
  };
}
