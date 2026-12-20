/**
 * 出图版式计算
 * 这里只有纯函数：纸张、裁切、比例尺、分辨率换算，便于单测
 */

/** 纸张尺寸（毫米），以横向为基准 */
export const PAPER_SIZE_MM = {
  A4: { widthMm: 297, heightMm: 210 },
  A3: { widthMm: 420, heightMm: 297 },
};

/** 出图按 96dpi 换算像素：屏幕与纸张的物理尺寸对得上 */
export const PRINT_DPI = 96;

/** 1 毫米等于多少像素 */
export function mmToPx(mm, dpi = PRINT_DPI) {
  return Math.round((mm * dpi) / 25.4);
}

/** 图签开启时在页脚基础上额外占用的高度（像素） */
export const CARTOUCHE_HEIGHT = 46;

/**
 * 纸张毫米尺寸
 * @param {'A4'|'A3'} paper
 * @param {'landscape'|'portrait'} layout
 */
export function getPaperSizeMm(paper = 'A4', layout = 'landscape') {
  const base = PAPER_SIZE_MM[paper] ?? PAPER_SIZE_MM.A4;
  return layout === 'portrait'
    ? { widthMm: base.heightMm, heightMm: base.widthMm }
    : { widthMm: base.widthMm, heightMm: base.heightMm };
}

/** 纸张像素尺寸 */
export function getPaperSizePx(paper, layout, dpi = PRINT_DPI) {
  const { widthMm, heightMm } = getPaperSizeMm(paper, layout);
  return { widthPx: mmToPx(widthMm, dpi), heightPx: mmToPx(heightMm, dpi) };
}

/**
 * 版面分区：标题区、图幅区、页脚区
 * cartoucheHeight 为图签额外占用的高度，默认 0 时保持原版式
 * @param {{ paperWidthPx: number, paperHeightPx: number, marginPx: number, cartoucheHeight?: number }} options
 */
export function computePrintBox({ paperWidthPx, paperHeightPx, marginPx, cartoucheHeight = 0 }) {
  const margin = Math.max(0, marginPx ?? 0);
  const headerHeight = Math.max(28, Math.round(margin * 1.2));
  const baseFooterHeight = Math.max(24, Math.round(margin * 0.9));
  const extra = Math.max(0, Number(cartoucheHeight) || 0);
  const footerHeight = baseFooterHeight + extra;

  return {
    headerHeight,
    footerHeight,
    boxX: margin,
    boxY: margin + headerHeight,
    boxW: paperWidthPx - margin * 2,
    boxH: paperHeightPx - margin * 2 - headerHeight - footerHeight,
  };
}

/** 指北针在画布上的摆放位置：图幅右上角 */
export function getNorthArrowLayout(box) {
  const size = 46;
  const padding = 12;
  return {
    x: box.boxX + box.boxW - size - padding,
    y: box.boxY + padding,
    size,
  };
}

/** 图签在页脚右侧的摆放位置 */
export function getCartoucheLayout(box) {
  const width = Math.min(360, Math.max(220, Math.round(box.boxW * 0.42)));
  const height = Math.max(40, box.footerHeight - 6);
  return {
    x: box.boxX + box.boxW - width,
    y: box.boxY + box.boxH + 3,
    width,
    height,
  };
}

/**
 * 等比裁切（cover）
 * 图幅框比例与地图视口比例通常不一致，居中裁掉多余部分，绝不拉伸变形
 * @returns {{sx:number, sy:number, sw:number, sh:number, dw:number, dh:number}|null}
 */
export function coverCrop(sourceWidth, sourceHeight, boxWidth, boxHeight) {
  if (!sourceWidth || !sourceHeight || !boxWidth || !boxHeight) return null;

  const ratio = Math.max(boxWidth / sourceWidth, boxHeight / sourceHeight);
  const sw = boxWidth / ratio;
  const sh = boxHeight / ratio;

  return {
    sx: (sourceWidth - sw) / 2,
    sy: (sourceHeight - sh) / 2,
    sw,
    sh,
    dw: boxWidth,
    dh: boxHeight,
  };
}

/** 距离可读化：不足 1 公里用米 */
export function formatDistance(meters) {
  if (!Number.isFinite(meters) || meters <= 0) return '—';
  if (meters >= 1000) return `${Number((meters / 1000).toFixed(2))} 公里`;
  return `${Number(meters.toFixed(2))} 米`;
}

/**
 * 比例尺：在不超过 maxPixels 的前提下，取「1 / 2 / 5 × 10ⁿ」的整数米
 * @param {number} metersPerPixel 纸面上 1 像素代表的地面米数
 */
export function pickScaleBar(metersPerPixel, maxPixels = 130) {
  if (!Number.isFinite(metersPerPixel) || metersPerPixel <= 0) return null;

  const maxMeters = metersPerPixel * maxPixels;
  const exponent = Math.floor(Math.log10(maxMeters));
  const candidates = [1, 2, 5, 10]
    .map((step) => Number((step * 10 ** exponent).toPrecision(12)))
    .filter((meters) => meters <= maxMeters);

  const meters = candidates.length ? candidates[candidates.length - 1] : maxMeters;
  return {
    meters,
    pixels: meters / metersPerPixel,
    label: formatDistance(meters),
  };
}

/**
 * 成图比例尺分母
 * 地面米数 / 纸面米数：纸面米数由图幅像素宽度按 dpi 折算
 * @param {{metersPerPixel: number, croppedCssWidth: number, boxWidthPx: number, dpi?: number}} options
 */
export function computeScaleDenominator({
  metersPerPixel,
  croppedCssWidth,
  boxWidthPx,
  dpi = PRINT_DPI,
}) {
  if (!Number.isFinite(metersPerPixel) || metersPerPixel <= 0) return 0;
  if (!croppedCssWidth || !boxWidthPx) return 0;

  const groundMeters = metersPerPixel * croppedCssWidth;
  const paperMeters = (boxWidthPx * 0.0254) / dpi;
  return groundMeters / paperMeters;
}

/** 比例尺文本：1:20,000 */
export function formatScaleRatio(denominator) {
  if (!Number.isFinite(denominator) || denominator <= 0) return '—';
  return `1:${Math.round(denominator).toLocaleString('en-US')}`;
}
