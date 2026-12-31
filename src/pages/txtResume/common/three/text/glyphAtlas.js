import * as THREE from 'three';

/**
 * 中文字形 SDF 图集（自建，不依赖外部字体文件）
 *
 * 为什么自己生成：
 * 1. 现成的 SDF 文字库要配一份 CJK 字体文件（动辄 10MB+），这个项目不该背这个体积；
 * 2. 简历用到的汉字只有几十个，按内容现场栅格化再转距离场，几十毫秒就能完成；
 * 3. 字形图集完全受控，字号、描边宽度、距离场半径都能按风格调。
 *
 * 流程：canvas 逐字栅格化 → 8SSEDT 求有符号距离 → 打包进单通道图集。
 */

// 距离场半径（图集像素）：越大边缘越软，也越容易糊；6 在 1x 屏上比较稳
const SDF_RANGE = 6;

export const DEFAULT_FONT =
  '"Noto Sans SC", "Microsoft YaHei", "PingFang SC", "Hiragino Sans GB", sans-serif';

/**
 * 8SSEDT：两趟扫描求每个像素到最近种子的欧氏距离
 * @param {number} size 边长
 * @param {Uint8Array} seedMask 1 表示种子像素
 * @returns {Float32Array} 距离（像素）
 */
function buildDistance(size, seedMask) {
  const total = size * size;
  const dx = new Int16Array(total);
  const dy = new Int16Array(total);
  const INF = 4095;

  for (let i = 0; i < total; i += 1) {
    if (seedMask[i]) {
      dx[i] = 0;
      dy[i] = 0;
    } else {
      dx[i] = INF;
      dy[i] = INF;
    }
  }

  const compare = (x, y, ox, oy) => {
    const nx = x + ox;
    const ny = y + oy;
    if (nx < 0 || ny < 0 || nx >= size || ny >= size) return;

    const i = y * size + x;
    const j = ny * size + nx;
    const ndx = dx[j] + ox;
    const ndy = dy[j] + oy;
    if (ndx * ndx + ndy * ndy < dx[i] * dx[i] + dy[i] * dy[i]) {
      dx[i] = ndx;
      dy[i] = ndy;
    }
  };

  // 正向扫描：只看左、上、左上、右上
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      compare(x, y, -1, 0);
      compare(x, y, 0, -1);
      compare(x, y, -1, -1);
      compare(x, y, 1, -1);
    }
  }

  // 反向扫描：右下四个方向
  for (let y = size - 1; y >= 0; y -= 1) {
    for (let x = size - 1; x >= 0; x -= 1) {
      compare(x, y, 1, 0);
      compare(x, y, 0, 1);
      compare(x, y, 1, 1);
      compare(x, y, -1, 1);
    }
  }

  const distance = new Float32Array(total);
  for (let i = 0; i < total; i += 1) {
    distance[i] = Math.sqrt(dx[i] * dx[i] + dy[i] * dy[i]);
  }
  return distance;
}

/**
 * 生成字形图集
 * @param {{ text: string, fontFamily?: string, fontSize?: number, padding?: number }} options
 * @returns {{
 *   texture: THREE.DataTexture,
 *   glyphs: Map<string, object>,
 *   fontSize: number,
 *   measure: (str: string, fontSizeWorld: number) => number,
 *   dispose: () => void,
 * }}
 */
export function createGlyphAtlas(options = {}) {
  const {
    text = '',
    fontFamily = DEFAULT_FONT,
    fontSize = 96,
    padding = 10,
  } = options;

  const chars = Array.from(new Set(Array.from(String(text))));
  const cell = Math.ceil(fontSize * 1.4) + padding * 2;
  const columns = Math.max(1, Math.ceil(Math.sqrt(chars.length)));
  const rows = Math.max(1, Math.ceil(chars.length / columns));
  const atlasWidth = columns * cell;
  const atlasHeight = rows * cell;

  // 栅格化用的离屏 canvas
  const glyphCanvas = document.createElement('canvas');
  glyphCanvas.width = cell;
  glyphCanvas.height = cell;
  const glyphContext = glyphCanvas.getContext('2d', { willReadFrequently: true });
  glyphContext.font = `${fontSize}px ${fontFamily}`;
  glyphContext.textBaseline = 'alphabetic';
  glyphContext.fillStyle = '#ffffff';

  // 只用来量宽度的上下文
  const measureContext = document.createElement('canvas').getContext('2d');
  measureContext.font = `${fontSize}px ${fontFamily}`;

  // 基线固定在格子中央偏下，保证所有字形共用一条基线
  const baselineCell = cell / 2 + fontSize * 0.34;
  const atlasData = new Uint8Array(atlasWidth * atlasHeight);
  const glyphs = new Map();

  chars.forEach((char, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const originX = column * cell;
    const originY = row * cell;

    const metrics = measureContext.measureText(char);
    const ascentPx = metrics.actualBoundingBoxAscent || fontSize * 0.7;
    const descentPx = metrics.actualBoundingBoxDescent || 0;
    const advance = metrics.width;
    const penCell = (cell - advance) / 2;

    glyphContext.clearRect(0, 0, cell, cell);
    glyphContext.fillText(char, penCell, baselineCell);

    const image = glyphContext.getImageData(0, 0, cell, cell).data;
    const inside = new Uint8Array(cell * cell);
    const outside = new Uint8Array(cell * cell);
    for (let i = 0; i < cell * cell; i += 1) {
      const filled = image[i * 4 + 3] > 127 ? 1 : 0;
      inside[i] = filled;
      outside[i] = filled ? 0 : 1;
    }

    const distanceToInk = buildDistance(cell, inside);
    const distanceToBackground = buildDistance(cell, outside);

    for (let y = 0; y < cell; y += 1) {
      for (let x = 0; x < cell; x += 1) {
        const i = y * cell + x;
        // 字形内为正、外为负，再把 [-RANGE, RANGE] 映射到 0..255
        const sdf = inside[i] ? distanceToBackground[i] : -distanceToInk[i];
        const normalized = Math.min(1, Math.max(0, sdf / (2 * SDF_RANGE) + 0.5));
        atlasData[(originY + y) * atlasWidth + (originX + x)] = Math.round(normalized * 255);
      }
    }

    glyphs.set(char, {
      advance,
      // 墨迹相对笔位的偏移：向右为正
      offsetX: -metrics.actualBoundingBoxLeft,
      inkWidth: metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight,
      ascent: ascentPx,
      descent: descentPx,
      u0: (originX + penCell - metrics.actualBoundingBoxLeft) / atlasWidth,
      u1: (originX + penCell + metrics.actualBoundingBoxRight) / atlasWidth,
      v0: (originY + baselineCell - ascentPx) / atlasHeight,
      v1: (originY + baselineCell + descentPx) / atlasHeight,
    });
  });

  const texture = new THREE.DataTexture(
    atlasData,
    atlasWidth,
    atlasHeight,
    THREE.RedFormat,
    THREE.UnsignedByteType,
  );
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;

  return {
    texture,
    glyphs,
    fontSize,
    // 世界单位下的字宽：图集里的像素步进按字号换算
    measure(str, fontSizeWorld) {
      const units = Array.from(String(str)).reduce(
        (sum, char) => sum + (glyphs.get(char)?.advance ?? fontSize * 0.5),
        0,
      );
      return (units / fontSize) * fontSizeWorld;
    },
    dispose() {
      texture.dispose();
    },
  };
}
