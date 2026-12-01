/**
 * 出图版面合成
 * 全部用 Canvas 2D 绘制：不依赖 html2canvas / dom-to-image，也不需要隐藏 DOM 截图
 */
import { computePrintBox, coverCrop } from './printLayout.js';

const FONT_FAMILY = '"PingFang SC", "Microsoft YaHei", "Helvetica Neue", sans-serif';

function setFont(context, size, weight = 400) {
  context.font = `${weight} ${size}px ${FONT_FAMILY}`;
}

/** 图例块：左下角，白底半透明，放不下时按行数截断 */
function drawLegend(context, box, entries) {
  const items = entries.slice(0, 12);
  const padding = 8;
  const lineHeight = 16;
  const swatch = 10;
  const titleHeight = 16;
  const width = Math.min(box.boxW * 0.42, 220);
  const height = padding * 2 + titleHeight + items.length * lineHeight;
  const x = box.boxX + 10;
  const y = box.boxY + box.boxH - height - 10;

  context.fillStyle = 'rgba(255, 255, 255, 0.88)';
  context.fillRect(x, y, width, height);
  context.strokeStyle = 'rgba(15, 23, 42, 0.2)';
  context.lineWidth = 1;
  context.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1);

  context.textBaseline = 'middle';
  setFont(context, 11, 600);
  context.fillStyle = '#0f172a';
  context.fillText('图例', x + padding, y + padding + titleHeight / 2);

  setFont(context, 11, 400);
  items.forEach((entry, index) => {
    const top = y + padding + titleHeight + index * lineHeight;
    const centerY = top + lineHeight / 2;
    const swatchY = centerY - swatch / 2;

    context.fillStyle = entry.color || '#cbd5e1';
    context.fillRect(x + padding, swatchY, swatch, swatch);
    context.strokeStyle = 'rgba(15, 23, 42, 0.14)';
    context.strokeRect(x + padding + 0.5, swatchY + 0.5, swatch - 1, swatch - 1);

    context.fillStyle = '#334155';
    // maxWidth 让超长文案自动压缩，不会压出图例框
    context.fillText(entry.label ?? '', x + padding + swatch + 6, centerY, width - padding * 2 - swatch - 6);
  });
}

/** 比例尺：右下角，带 0 / 中 / 尾三处刻度 */
function drawScaleBar(context, box, scaleBar, scaleText) {
  const padding = 12;
  const pixels = Math.max(24, Math.round(scaleBar.pixels));
  const right = box.boxX + box.boxW - padding;
  const startX = right - pixels;
  const baseY = box.boxY + box.boxH - padding - 14;

  // 底衬保证在深色底图上也可读
  context.fillStyle = 'rgba(255, 255, 255, 0.82)';
  context.fillRect(startX - 8, baseY - 22, pixels + 16, 38);

  context.strokeStyle = '#0f172a';
  context.lineWidth = 1.4;
  context.beginPath();
  context.moveTo(startX, baseY);
  context.lineTo(startX + pixels, baseY);
  [0, 0.5, 1].forEach((ratio) => {
    const tickX = startX + pixels * ratio;
    const half = ratio === 0.5 ? 3 : 5;
    context.moveTo(tickX, baseY - half);
    context.lineTo(tickX, baseY + half);
  });
  context.stroke();

  setFont(context, 10, 400);
  context.fillStyle = '#0f172a';
  context.textBaseline = 'alphabetic';
  context.textAlign = 'left';
  context.fillText('0', startX, baseY - 8);
  context.textAlign = 'right';
  context.fillText(scaleBar.label, startX + pixels, baseY - 8);
  if (scaleText) {
    context.fillText(scaleText, startX + pixels, baseY + 15);
  }
  context.textAlign = 'left';
}

/** 页脚：左侧署名与制图日期，右侧比例尺 */
function drawFooter(context, box, { footerText, dateText, scaleText }) {
  const centerY = box.boxY + box.boxH + box.footerHeight / 2;
  setFont(context, 10, 400);
  context.textBaseline = 'middle';
  context.fillStyle = '#64748b';

  const leftText = [footerText, dateText].filter(Boolean).join('  ');
  if (leftText) {
    context.textAlign = 'left';
    context.fillText(leftText, box.boxX, centerY);
  }
  if (scaleText) {
    context.textAlign = 'right';
    context.fillText(`比例尺 ${scaleText}`, box.boxX + box.boxW, centerY);
    context.textAlign = 'left';
  }
}

/**
 * 合成出图版面
 * @param {object} options
 * @param {number} options.paperWidthPx
 * @param {number} options.paperHeightPx
 * @param {number} options.marginPx
 * @param {string} options.title
 * @param {HTMLImageElement} options.mapImage 地图位图
 * @param {Array<{label: string, color?: string}>} [options.legendEntries]
 * @param {{pixels: number, label: string}|null} [options.scaleBar]
 * @param {string} [options.scaleText]
 * @param {string} [options.footerText]
 * @param {string} [options.dateText]
 * @returns {HTMLCanvasElement}
 */
export function composePrintCanvas(options) {
  const {
    paperWidthPx,
    paperHeightPx,
    marginPx,
    title,
    mapImage,
    legendEntries = [],
    scaleBar = null,
    scaleText = '',
    footerText = '',
    dateText = '',
  } = options;

  const canvas = document.createElement('canvas');
  canvas.width = paperWidthPx;
  canvas.height = paperHeightPx;
  const context = canvas.getContext('2d');

  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);

  const box = computePrintBox({ paperWidthPx, paperHeightPx, marginPx });

  // 标题
  const titleSize = Math.max(14, Math.round(box.headerHeight * 0.44));
  setFont(context, titleSize, 600);
  context.fillStyle = '#0f172a';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(title || '无标题', canvas.width / 2, marginPx + box.headerHeight / 2);
  context.textAlign = 'left';

  // 图幅：等比裁切后铺满，图幅框与视口比例不一致也不会变形
  const crop = coverCrop(mapImage.width, mapImage.height, box.boxW, box.boxH);
  if (crop) {
    context.save();
    context.beginPath();
    context.rect(box.boxX, box.boxY, box.boxW, box.boxH);
    context.clip();
    context.drawImage(
      mapImage,
      crop.sx,
      crop.sy,
      crop.sw,
      crop.sh,
      box.boxX,
      box.boxY,
      crop.dw,
      crop.dh
    );
    context.restore();
  }
  context.strokeStyle = '#94a3b8';
  context.lineWidth = 1;
  context.strokeRect(box.boxX + 0.5, box.boxY + 0.5, box.boxW - 1, box.boxH - 1);

  if (legendEntries.length) drawLegend(context, box, legendEntries);
  if (scaleBar) drawScaleBar(context, box, scaleBar, scaleText);
  drawFooter(context, box, { footerText, dateText, scaleText });

  return canvas;
}
