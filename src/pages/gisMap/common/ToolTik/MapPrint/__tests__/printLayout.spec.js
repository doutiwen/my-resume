import { describe, it, expect } from 'vitest';
import {
  CARTOUCHE_HEIGHT,
  computePrintBox,
  computeScaleDenominator,
  coverCrop,
  formatDistance,
  formatScaleRatio,
  getCartoucheLayout,
  getNorthArrowLayout,
  getPaperSizeMm,
  getPaperSizePx,
  pickScaleBar,
} from '../printLayout.js';

describe('W 组：出图版式计算', () => {
  it('W1 纸张毫米尺寸：纵向与横向互换', () => {
    expect(getPaperSizeMm('A4', 'landscape')).toEqual({ widthMm: 297, heightMm: 210 });
    expect(getPaperSizeMm('A4', 'portrait')).toEqual({ widthMm: 210, heightMm: 297 });
    expect(getPaperSizeMm('A3', 'landscape')).toEqual({ widthMm: 420, heightMm: 297 });
    // 未知纸张退化为 A4
    expect(getPaperSizeMm('A5', 'landscape')).toEqual({ widthMm: 297, heightMm: 210 });
  });

  it('W2 纸张像素尺寸按 96dpi 折算', () => {
    expect(getPaperSizePx('A4', 'landscape')).toEqual({ widthPx: 1123, heightPx: 794 });
  });

  it('W3 版面分区：标题、图幅、页脚都落在纸张内', () => {
    const box = computePrintBox({ paperWidthPx: 1123, paperHeightPx: 794, marginPx: 15 });
    expect(box.boxW).toBeGreaterThan(0);
    expect(box.boxH).toBeGreaterThan(0);
    expect(box.boxX).toBe(15);
    expect(box.boxY).toBe(15 + box.headerHeight);
    expect(box.boxY + box.boxH + box.footerHeight).toBeLessThanOrEqual(794);
  });

  it('W4 等比裁切：宽图取中裁高度，且不拉伸', () => {
    const crop = coverCrop(2000, 1000, 500, 500);
    expect(crop.sw).toBe(1000);
    expect(crop.sh).toBe(1000);
    expect(crop.sx).toBe(500);
    expect(crop.sy).toBe(0);
    expect(crop.dw).toBe(500);
    expect(crop.dh).toBe(500);
  });

  it('W5 等比裁切：竖图取中裁宽度', () => {
    const crop = coverCrop(1000, 2000, 500, 500);
    expect(crop.sw).toBe(1000);
    expect(crop.sh).toBe(1000);
    expect(crop.sx).toBe(0);
    expect(crop.sy).toBe(500);
    expect(coverCrop(0, 0, 100, 100)).toBeNull();
  });

  it('W6 比例尺取 1/2/5 × 10ⁿ 的整数米长度', () => {
    const bar = pickScaleBar(5000, 130);
    expect(bar.meters).toBe(500000);
    expect(bar.pixels).toBe(100);
    expect(bar.label).toBe('500 公里');
  });

  it('W7 比例尺在高倍缩放下仍取整数', () => {
    const bar = pickScaleBar(0.5, 100);
    expect(bar.meters).toBe(50);
    expect(bar.pixels).toBe(100);
    expect(pickScaleBar(0)).toBeNull();
  });

  it('W8 成图比例尺分母：纸面像素与屏幕像素一致时退化为 96dpi 换算', () => {
    const denominator = computeScaleDenominator({
      metersPerPixel: 1,
      croppedCssWidth: 800,
      boxWidthPx: 800,
    });
    expect(denominator).toBeCloseTo(3779.53, 1);
    expect(computeScaleDenominator({ metersPerPixel: 0, croppedCssWidth: 1, boxWidthPx: 1 })).toBe(0);
  });

  it('W9 比例尺文本与距离可读化', () => {
    expect(formatScaleRatio(3779.53)).toBe('1:3,780');
    expect(formatScaleRatio(0)).toBe('—');
    expect(formatDistance(500)).toBe('500 米');
    expect(formatDistance(2000)).toBe('2 公里');
    expect(formatDistance(0)).toBe('—');
  });

  it('W10 开启图签后页脚增高、图幅缩小，仍不超出纸张', () => {
    const base = computePrintBox({ paperWidthPx: 1123, paperHeightPx: 794, marginPx: 15 });
    const withCartouche = computePrintBox({
      paperWidthPx: 1123,
      paperHeightPx: 794,
      marginPx: 15,
      cartoucheHeight: CARTOUCHE_HEIGHT,
    });
    expect(withCartouche.footerHeight).toBe(base.footerHeight + CARTOUCHE_HEIGHT);
    expect(withCartouche.boxH).toBe(base.boxH - CARTOUCHE_HEIGHT);
    expect(withCartouche.boxY + withCartouche.boxH + withCartouche.footerHeight).toBeLessThanOrEqual(
      794
    );
  });

  it('W11 指北针位于图幅右上角，图签位于页脚右侧且不重叠', () => {
    const box = computePrintBox({
      paperWidthPx: 1123,
      paperHeightPx: 794,
      marginPx: 15,
      cartoucheHeight: CARTOUCHE_HEIGHT,
    });
    const arrow = getNorthArrowLayout(box);
    expect(arrow.x + arrow.size).toBeLessThanOrEqual(box.boxX + box.boxW);
    expect(arrow.y).toBeGreaterThan(box.boxY);
    expect(arrow.y + arrow.size).toBeLessThan(box.boxY + box.boxH);

    const cartouche = getCartoucheLayout(box);
    expect(cartouche.x).toBeGreaterThan(box.boxX);
    expect(cartouche.x + cartouche.width).toBeLessThanOrEqual(box.boxX + box.boxW);
    expect(cartouche.y).toBeGreaterThanOrEqual(box.boxY + box.boxH);
    expect(cartouche.y + cartouche.height).toBeLessThanOrEqual(
      box.boxY + box.boxH + box.footerHeight
    );
  });
});
