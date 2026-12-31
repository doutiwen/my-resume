import * as THREE from 'three';
import { wrapText } from './wrapText';
import { DEFAULT_FONT } from './glyphAtlas';

/**
 * 贴图文字（管线 B）
 *
 * 把整段文字画进一张 canvas 再贴到平面上。
 * 优点：中文排版、字重、行距完全由 canvas 排版引擎负责，实现简单、渲染成本低；
 * 代价：清晰度被纹理分辨率上限锁死，推近就会糊——所以要按「屏幕像素密度」反推纹理尺寸。
 */

// 每世界单位的纹理像素数：越大越清晰，显存也越贵
export const DEFAULT_TEXELS_PER_UNIT = 520;

/**
 * @param {object} options
 * @param {string} options.text
 * @param {number} options.width 平面宽（世界单位）
 * @param {number} options.height 平面高（世界单位）
 * @param {number} [options.fontSizeWorld] 字号（世界单位）
 * @param {number} [options.lineHeight]
 * @param {string} [options.color]
 * @param {number} [options.texelsPerUnit]
 * @param {string} [options.fontFamily]
 * @param {'left'|'center'} [options.align]
 * @param {number} [options.padding] 内边距（世界单位）
 * @returns {THREE.Mesh}
 */
export function createTextureText(options) {
  const {
    text,
    lines: presetLines,
    width,
    height,
    fontSizeWorld = 0.072,
    lineHeight = 1.55,
    color = '#F7EBD6',
    texelsPerUnit = DEFAULT_TEXELS_PER_UNIT,
    fontFamily = DEFAULT_FONT,
    align = 'center',
    padding = 0.03,
  } = options;

  const pxWidth = Math.max(64, Math.round(width * texelsPerUnit));
  const pxHeight = Math.max(64, Math.round(height * texelsPerUnit));
  const fontPx = fontSizeWorld * texelsPerUnit;
  const paddingPx = padding * texelsPerUnit;

  const canvas = document.createElement('canvas');
  canvas.width = pxWidth;
  canvas.height = pxHeight;
  const context = canvas.getContext('2d');
  context.font = `${fontPx}px ${fontFamily}`;
  context.textBaseline = 'alphabetic';
  context.fillStyle = color;

  // 断行可以复用外部结果（与 SDF 管线保持一致），没有就用 canvas 自己的度量
  const lines =
    presetLines ??
    wrapText(text, pxWidth - paddingPx * 2, (str) => context.measureText(str).width);
  const lineStep = lineHeight * fontPx;
  const blockHeight = lineStep * lines.length;
  const top = (pxHeight - blockHeight) / 2;

  lines.forEach((line, index) => {
    const lineWidth = context.measureText(line).width;
    const x = align === 'center' ? (pxWidth - lineWidth) / 2 : paddingPx;
    const baseline = top + lineStep * (index + 0.72);
    context.fillText(line, x, baseline);
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;

  const material = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
  });

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), material);
  mesh.frustumCulled = false;
  return mesh;
}
