import fs from 'node:fs';
import { createCanvas, GlobalFonts } from '@napi-rs/canvas';
import { wrapText } from './wrapText.js';

/**
 * 构建期牌面 Canvas 与字体工具
 *
 * 统一字体注册、世界坐标到画布像素的换算、文本块绘制、分隔线、圆角框、标签行与成品输出。
 */

const FONT_FAMILY = 'ResumeWorldSans';

export const COLORS = {
  text: '#F7EBD6',
  muted: '#C4B096',
  dim: '#9C856B',
  body: '#F2E4CC',
  divider: '#7A5B3A',
  label: '#D9A15A',
  copper: '#D08040',
  outline: '#0F0A06',
};

const FONT_CANDIDATES = [
  process.env.RESUME_FONT_PATH,
  'C:/Windows/Fonts/msyh.ttc',
  'C:/Windows/Fonts/msyh.ttf',
  'C:/Windows/Fonts/simhei.ttf',
  '/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc',
  '/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc',
  '/System/Library/Fonts/PingFang.ttc',
].filter(Boolean);

let fontReady = false;

export function ensureFont() {
  if (fontReady) return;
  for (const candidate of FONT_CANDIDATES) {
    if (!fs.existsSync(candidate)) continue;
    try {
      GlobalFonts.registerFromPath(candidate, FONT_FAMILY);
      fontReady = true;
      return;
    } catch {
      // 尝试下一个候选字体
    }
  }
  throw new Error(
    '[resume-bake] 未找到可用的中文字体，请通过环境变量 RESUME_FONT_PATH 指定字体文件路径',
  );
}

export function createSurface(size, ppu) {
  const widthPx = Math.max(1, Math.round(size.width * ppu));
  const heightPx = Math.max(1, Math.round(size.height * ppu));
  const canvas = createCanvas(widthPx, heightPx);
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, widthPx, heightPx);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.lineJoin = 'round';
  return { canvas, ctx, ppu, widthPx, heightPx, size };
}

// 世界坐标（原点在牌面中心，y 向上）→ 画布像素（原点左上，y 向下）
export const toCanvasX = (surface, x) => surface.widthPx / 2 + x * surface.ppu;
export const toCanvasTopY = (surface, top) => surface.heightPx / 2 - top * surface.ppu;

export function setFont(surface, fontSizeWorld) {
  const fontPx = fontSizeWorld * surface.ppu;
  surface.ctx.font = `${fontPx}px ${FONT_FAMILY}`;
  return fontPx;
}

export function drawTextBlock(surface, options) {
  const {
    text,
    x = 0,
    top = 0,
    fontSize = 0.1,
    maxWidth = 1,
    lineHeight = 1.4,
    color = COLORS.text,
    align = 'left',
    outline = 0,
  } = options;

  if (!text) return 0;

  const { ctx } = surface;
  const fontPx = setFont(surface, fontSize);
  const maxWidthPx = maxWidth * surface.ppu;
  const lines = wrapText(text, maxWidthPx, (str) => ctx.measureText(str).width);
  const lineStepPx = lineHeight * fontPx;
  const xPx = toCanvasX(surface, x);
  const topPx = toCanvasTopY(surface, top);

  ctx.textAlign = align === 'center' ? 'center' : 'left';
  ctx.textBaseline = 'top';

  lines.forEach((line, index) => {
    const y = topPx + index * lineStepPx;
    if (outline > 0) {
      ctx.strokeStyle = COLORS.outline;
      ctx.lineWidth = Math.max(1, fontPx * outline);
      ctx.strokeText(line, xPx, y);
    }
    ctx.fillStyle = color;
    ctx.fillText(line, xPx, y);
  });

  return lineHeight * fontSize * lines.length;
}

export function drawDivider(surface, { left, width, y, thickness = 0.008 }) {
  const { ctx } = surface;
  const heightPx = Math.max(1, Math.round(thickness * surface.ppu));
  ctx.fillStyle = COLORS.divider;
  ctx.fillRect(
    toCanvasX(surface, left),
    toCanvasTopY(surface, y) - heightPx / 2,
    width * surface.ppu,
    heightPx,
  );
}

export function roundedRectPath(ctx, x, y, width, height, radius) {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

export function finishBoard(surface, file, kind, extraMeta = {}) {
  return {
    buffer: surface.canvas.toBuffer('image/png'),
    meta: {
      file,
      kind,
      widthWorld: surface.size.width,
      heightWorld: surface.size.height,
      pixelWidth: surface.widthPx,
      pixelHeight: surface.heightPx,
      ...extraMeta,
    },
  };
}

export function formatMetricValue(metric) {
  const decimals = Number.isInteger(metric.decimals) ? metric.decimals : 0;
  const value = decimals > 0 ? Number(metric.value).toFixed(decimals) : String(metric.value);
  return `${value}${metric.unit ?? ''}`;
}

export function formatEntryPeriod(entry) {
  return `${entry.start} — ${entry.end ?? '至今'}`;
}

export function measureTextBlockHeight(surface, text, { fontSize, maxWidth, lineHeight = 1.2 }) {
  if (!text) return 0;
  setFont(surface, fontSize);
  const lines = wrapText(text, maxWidth * surface.ppu, (str) =>
    surface.ctx.measureText(str).width,
  );
  return lines.length * lineHeight * fontSize;
}

export function fitSingleLine(surface, text, maxWidth, startFont, minFont = 0.03) {
  for (let fontSize = startFont; fontSize >= minFont - 1e-9; fontSize -= 0.002) {
    setFont(surface, fontSize);
    if (surface.ctx.measureText(text).width / surface.ppu <= maxWidth) return fontSize;
  }
  return minFont;
}

export function drawRoundedBox(surface, { left, top, width, height, fill, stroke, radius = 0.025 }) {
  const { ctx } = surface;
  const x = toCanvasX(surface, left);
  const y = toCanvasTopY(surface, top);
  const w = width * surface.ppu;
  const h = height * surface.ppu;
  roundedRectPath(ctx, x, y, w, h, radius * surface.ppu);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = Math.max(1, 0.005 * surface.ppu);
    ctx.stroke();
  }
}
