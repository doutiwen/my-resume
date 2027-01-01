import {
  BOARD_SIZES,
  BOARD_PIXELS_PER_UNIT,
} from '../../../src/pages/txtResume/common/pipeline/boardSpecs.js';
import {
  BOARD_KEY,
  boardFileForKey,
} from '../../../src/pages/txtResume/common/contracts/boardKeys.js';
import { wrapText } from '../wrapText.js';
import {
  COLORS,
  createSurface,
  toCanvasX,
  toCanvasTopY,
  setFont,
  drawTextBlock,
  drawDivider,
  finishBoard,
  measureTextBlockHeight,
  fitSingleLine,
  drawRoundedBox,
} from '../canvas.js';

/** 能力换乘厅菜单、证据详情分页与交互元数据烘焙 */

function capabilityMenuGeometry() {
  const size = BOARD_SIZES.capabilityMenu;
  const padX = 0.1;
  const contentWidth = size.width - padX * 2;
  const left = -size.width / 2 + padX;
  const top = size.height / 2 - 0.12;
  const titleHeight = 0.095 * 1.25;
  const listTop = top - titleHeight - 0.055 - 0.075;
  const bottom = -size.height / 2 + 0.09;
  return {
    size,
    padX,
    contentWidth,
    left,
    top,
    titleHeight,
    listTop,
    bottom,
    available: listTop - bottom,
  };
}

function computeCapabilityMenuRows(count) {
  const geometry = capabilityMenuGeometry();
  if (!count) return [];
  const rowHeight = Math.min(0.17, geometry.available / count);
  return Array.from({ length: count }, (_, index) => ({
    rowHeight,
    centerY: geometry.listTop - index * rowHeight - rowHeight / 2,
    height: rowHeight - 0.012,
  }));
}

// 菜单牌每个能力各烘焙一张（选中态不同），行点击区域坐标由同一份布局推导
function bakeCapabilityMenus(resume, add) {
  const capabilities = resume.capabilities ?? [];
  const evidence = resume.derived.capabilityEvidence ?? {};
  const geometry = capabilityMenuGeometry();
  const surfacePpu = BOARD_PIXELS_PER_UNIT.capabilityMenu;

  if (!capabilities.length) {
    const surface = createSurface(geometry.size, surfacePpu);
    drawTextBlock(surface, {
      text: '能力换乘厅',
      x: geometry.left,
      top: geometry.top,
      fontSize: 0.095,
      maxWidth: geometry.contentWidth,
      lineHeight: 1.25,
      color: COLORS.text,
      outline: 0.04,
    });
    drawDivider(surface, {
      left: geometry.left,
      width: geometry.contentWidth,
      y: geometry.top - geometry.titleHeight - 0.055,
    });
    drawTextBlock(surface, {
      text: '暂无能力维度',
      x: 0,
      top: 0.1,
      fontSize: 0.058,
      maxWidth: geometry.contentWidth,
      lineHeight: 1.35,
      color: COLORS.muted,
      align: 'center',
    });
    add(
      BOARD_KEY.capabilityMenuEmpty,
      finishBoard(
        surface,
        boardFileForKey(BOARD_KEY.capabilityMenuEmpty),
        'capability-menu',
      ),
    );
    return { rows: [] };
  }

  const rowLayouts = computeCapabilityMenuRows(capabilities.length);
  const menuRows = capabilities.map((cap, index) => ({
    capabilityId: cap.id,
    x: geometry.left + geometry.contentWidth / 2,
    y: rowLayouts[index].centerY,
    width: geometry.contentWidth,
    height: rowLayouts[index].height,
  }));

  capabilities.forEach((selectedCap) => {
    const surface = createSurface(geometry.size, surfacePpu);
    const titleHeight = drawTextBlock(surface, {
      text: '能力换乘厅',
      x: geometry.left,
      top: geometry.top,
      fontSize: 0.095,
      maxWidth: geometry.contentWidth,
      lineHeight: 1.25,
      color: COLORS.text,
      outline: 0.04,
    });
    drawDivider(surface, {
      left: geometry.left,
      width: geometry.contentWidth,
      y: geometry.top - titleHeight - 0.055,
    });

    const { ctx } = surface;
    capabilities.forEach((cap, index) => {
      const { rowHeight, centerY } = rowLayouts[index];
      const selected = cap.id === selectedCap.id;
      const rowTop = centerY + rowHeight / 2 - 0.008;
      const rowBoxHeight = rowHeight - 0.016;

      if (selected) {
        drawRoundedBox(surface, {
          left: geometry.left + 0.006,
          top: rowTop,
          width: geometry.contentWidth - 0.012,
          height: rowBoxHeight,
          fill: 'rgba(208, 128, 64, 0.18)',
          stroke: COLORS.copper,
          radius: 0.035,
        });
      }

      const name = `${String(index + 1).padStart(2, '0')}  ${cap.name}`;
      const countText = `${evidence[cap.id]?.length ?? 0} 条`;
      const maxNameWidth = geometry.contentWidth - 0.3;
      const nameFont = fitSingleLine(
        surface,
        name,
        maxNameWidth,
        Math.min(0.058, rowHeight * 0.36),
        0.03,
      );
      setFont(surface, nameFont);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = selected ? COLORS.text : COLORS.muted;
      ctx.fillText(
        name,
        toCanvasX(surface, geometry.left + (selected ? 0.05 : 0.04)),
        toCanvasTopY(surface, centerY),
      );

      setFont(surface, Math.min(0.044, rowHeight * 0.26));
      ctx.textAlign = 'right';
      ctx.fillStyle = selected ? COLORS.label : COLORS.dim;
      ctx.fillText(
        countText,
        toCanvasX(surface, geometry.left + geometry.contentWidth - 0.045),
        toCanvasTopY(surface, centerY),
      );
    });

    const menuKey = BOARD_KEY.capabilityMenu(selectedCap.id);
    add(menuKey, finishBoard(surface, boardFileForKey(menuKey), 'capability-menu'));
  });

  return { rows: menuRows };
}

function measureEvidenceItems(surface, evidence, width, scale) {
  const sourceFont = 0.042 * scale;
  const textFont = 0.054 * scale;
  const sourceLineHeight = 1.3;
  const textLineHeight = 1.4;
  const sourceGap = 0.012 * scale;
  const maxWidthPx = width * surface.ppu;
  const { ctx } = surface;

  return evidence.map((item) => {
    const source = `${item.entry.start} · ${item.entry.org}`;
    setFont(surface, sourceFont);
    const sourceLines = wrapText(source, maxWidthPx, (str) => ctx.measureText(str).width);
    const sourceHeight = sourceLines.length * sourceLineHeight * sourceFont;
    setFont(surface, textFont);
    const textLines = wrapText(`· ${item.text}`, maxWidthPx, (str) => ctx.measureText(str).width);
    const textHeight = textLines.length * textLineHeight * textFont;
    return {
      item,
      sourceLines,
      textLines,
      sourceFont,
      textFont,
      sourceLineHeight,
      textLineHeight,
      sourceGap,
      height: sourceHeight + sourceGap + textHeight,
    };
  });
}

// 按页面可用高度贪心分页，避免运行时再做换行与高度计算
function packEvidencePages(items, bodyHeight, gap) {
  if (!items.length) return [[]];
  const pages = [];
  let page = [];
  let used = 0;
  items.forEach((item) => {
    const extra = (page.length ? gap : 0) + item.height;
    if (page.length && used + extra > bodyHeight + 1e-6) {
      pages.push(page);
      page = [item];
      used = item.height;
    } else {
      page.push(item);
      used += extra;
    }
  });
  if (page.length) pages.push(page);
  return pages;
}

function drawPagerPill(surface, { text, left, centerY, width, height, enabled }) {
  const top = centerY + height / 2;
  drawRoundedBox(surface, {
    left,
    top,
    width,
    height,
    fill: enabled ? 'rgba(208, 128, 64, 0.14)' : 'rgba(255, 255, 255, 0.03)',
    stroke: enabled ? COLORS.copper : COLORS.divider,
    radius: height / 2,
  });
  const fontSize = height * 0.58;
  setFont(surface, fontSize);
  const { ctx } = surface;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = enabled ? COLORS.text : COLORS.dim;
  ctx.fillText(text, toCanvasX(surface, left + width / 2), toCanvasTopY(surface, centerY));
}

function bakeCapabilityDetails(resume, add) {
  const capabilities = resume.capabilities ?? [];
  const evidenceMap = resume.derived.capabilityEvidence ?? {};
  const size = BOARD_SIZES.capabilityDetail;
  const ppu = BOARD_PIXELS_PER_UNIT.capabilityDetail;

  const surface = createSurface(size, ppu);
  const padX = 0.13;
  const left = -size.width / 2 + padX;
  const contentWidth = size.width - padX * 2;
  const top = size.height / 2 - 0.12;

  if (!capabilities.length) {
    drawTextBlock(surface, {
      text: '暂无能力证据',
      x: 0,
      top: 0.1,
      fontSize: 0.06,
      maxWidth: contentWidth,
      lineHeight: 1.35,
      color: COLORS.muted,
      align: 'center',
    });
    add(
      BOARD_KEY.capabilityDetailEmpty,
      finishBoard(
        surface,
        boardFileForKey(BOARD_KEY.capabilityDetailEmpty),
        'capability-detail',
      ),
    );
    return {};
  }

  const itemsMeta = {};

  capabilities.forEach((cap) => {
    const evidence = evidenceMap[cap.id] ?? [];
    const nameHeight = measureTextBlockHeight(surface, cap.name, {
      fontSize: 0.125,
      maxWidth: contentWidth,
      lineHeight: 1.2,
    });
    const descHeight = measureTextBlockHeight(surface, cap.desc, {
      fontSize: 0.054,
      maxWidth: contentWidth,
      lineHeight: 1.35,
    });
    let cursor = top - nameHeight - 0.012;
    const descTop = cursor;
    if (descHeight) cursor -= descHeight + 0.035;
    const dividerY = cursor;
    const labelTop = dividerY - 0.045;
    const labelFont = 0.048;
    const labelHeight = labelFont * 1.2;
    const bodyTop = labelTop - labelHeight - 0.035;
    const bodyBottom = -size.height / 2 + 0.15;
    const bodyHeight = bodyTop - bodyBottom;

    // 整体缩放证据字号，取能把全部证据排进最多 8 页的最大字号
    let chosen = null;
    for (let scale = 1; scale >= 0.72; scale -= 0.04) {
      const measured = measureEvidenceItems(surface, evidence, contentWidth, scale);
      if (measured.some((item) => item.height > bodyHeight)) continue;
      const gap = 0.045 * scale;
      const pages = packEvidencePages(measured, bodyHeight, gap);
      if (pages.length <= 8) {
        chosen = { scale, measured, gap, pages };
        break;
      }
    }

    if (!chosen) {
      throw new Error(
        `[resume-bake] 能力「${cap.name}」的证据过多或单条过长，换乘厅展示牌放不下，请精简内容`,
      );
    }

    const totalPages = chosen.pages.length;
    const pageMeta = [];

    chosen.pages.forEach((pageItems, pageIndex) => {
      const pageSurface = createSurface(size, ppu);
      drawTextBlock(pageSurface, {
        text: cap.name,
        x: left,
        top,
        fontSize: 0.125,
        maxWidth: contentWidth,
        lineHeight: 1.2,
        color: COLORS.text,
        outline: 0.04,
      });
      if (cap.desc) {
        drawTextBlock(pageSurface, {
          text: cap.desc,
          x: left,
          top: descTop,
          fontSize: 0.054,
          maxWidth: contentWidth,
          lineHeight: 1.35,
          color: COLORS.muted,
        });
      }
      drawDivider(pageSurface, {
        left,
        width: contentWidth,
        y: dividerY,
      });
      const label =
        totalPages > 1
          ? `证据 ${evidence.length} 条 · 第 ${pageIndex + 1}/${totalPages} 页`
          : `证据 ${evidence.length} 条`;
      drawTextBlock(pageSurface, {
        text: label,
        x: left,
        top: labelTop,
        fontSize: labelFont,
        maxWidth: contentWidth,
        lineHeight: 1.2,
        color: COLORS.label,
        outline: 0.015,
      });

      const { ctx } = pageSurface;
      let bodyCursor = bodyTop;
      const evidenceRects = [];

      if (!pageItems.length) {
        drawTextBlock(pageSurface, {
          text: '暂无证据',
          x: left,
          top: bodyTop - 0.08,
          fontSize: 0.06,
          maxWidth: contentWidth,
          lineHeight: 1.35,
          color: COLORS.muted,
        });
      }

      pageItems.forEach((measuredItem) => {
        const itemTop = bodyCursor;
        setFont(pageSurface, measuredItem.sourceFont);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = COLORS.muted;
        const sourceStep = measuredItem.sourceLineHeight * measuredItem.sourceFont * ppu;
        const sourceTopPx = toCanvasTopY(pageSurface, itemTop);
        measuredItem.sourceLines.forEach((line, lineIndex) => {
          ctx.fillText(line, toCanvasX(pageSurface, left), sourceTopPx + lineIndex * sourceStep);
        });
        const sourceBottom =
          itemTop -
          measuredItem.sourceLines.length *
            measuredItem.sourceLineHeight *
            measuredItem.sourceFont;
        const textTop = sourceBottom - measuredItem.sourceGap;
        setFont(pageSurface, measuredItem.textFont);
        ctx.fillStyle = COLORS.body;
        const textStep = measuredItem.textLineHeight * measuredItem.textFont * ppu;
        const textTopPx = toCanvasTopY(pageSurface, textTop);
        measuredItem.textLines.forEach((line, lineIndex) => {
          ctx.fillText(line, toCanvasX(pageSurface, left), textTopPx + lineIndex * textStep);
        });

        evidenceRects.push({
          entryId: measuredItem.item.entry.id,
          x: left + contentWidth / 2,
          y: itemTop - measuredItem.height / 2,
          width: contentWidth,
          height: measuredItem.height,
        });

        bodyCursor =
          itemTop -
          measuredItem.height -
          (pageItems.indexOf(measuredItem) < pageItems.length - 1 ? chosen.gap : 0);
      });

      const meta = {
        key: BOARD_KEY.capabilityDetail(cap.id, pageIndex),
        evidence: evidenceRects,
        prev: null,
        next: null,
      };

      if (totalPages > 1) {
        const pagerCenterY = -size.height / 2 + 0.085;
        const pillHeight = 0.065;
        const pagerFont = pillHeight * 0.58;
        setFont(pageSurface, pagerFont);
        const prevText = '‹ 上一页';
        const nextText = '下一页 ›';
        const prevWidth = ctx.measureText(prevText).width / ppu + 0.06;
        const nextWidth = ctx.measureText(nextText).width / ppu + 0.06;
        const prevLeft = left;
        const nextLeft = left + contentWidth - nextWidth;

        drawPagerPill(pageSurface, {
          text: prevText,
          left: prevLeft,
          centerY: pagerCenterY,
          width: prevWidth,
          height: pillHeight,
          enabled: pageIndex > 0,
        });
        drawPagerPill(pageSurface, {
          text: nextText,
          left: nextLeft,
          centerY: pagerCenterY,
          width: nextWidth,
          height: pillHeight,
          enabled: pageIndex < totalPages - 1,
        });

        if (pageIndex > 0) {
          meta.prev = {
            x: prevLeft + prevWidth / 2,
            y: pagerCenterY,
            width: prevWidth,
            height: pillHeight,
          };
        }
        if (pageIndex < totalPages - 1) {
          meta.next = {
            x: nextLeft + nextWidth / 2,
            y: pagerCenterY,
            width: nextWidth,
            height: pillHeight,
          };
        }
      }

      add(
        meta.key,
        finishBoard(pageSurface, boardFileForKey(meta.key), 'capability-detail'),
      );
      pageMeta.push(meta);
    });

    itemsMeta[cap.id] = {
      menuKey: BOARD_KEY.capabilityMenu(cap.id),
      pages: pageMeta,
    };
  });

  return itemsMeta;
}

export function bakeCapabilityInterchange(resume, add) {
  const { rows } = bakeCapabilityMenus(resume, add);
  const items = bakeCapabilityDetails(resume, add);
  const capabilities = resume.capabilities ?? [];
  return {
    order: capabilities.map((cap) => cap.id),
    defaultId: capabilities[0]?.id ?? null,
    menuRows: rows,
    items,
    empty: {
      menuKey: BOARD_KEY.capabilityMenuEmpty,
      detailKey: BOARD_KEY.capabilityDetailEmpty,
    },
  };
}

