import {
  BOARD_SIZES,
  BOARD_PIXELS_PER_UNIT,
} from '../../../src/pages/txtResume/common/pipeline/boardSpecs.js';
import {
  BOARD_KEY,
  boardFileForKey,
} from '../../../src/pages/txtResume/common/contracts/boardKeys.js';
import {
  COLORS,
  createSurface,
  toCanvasX,
  toCanvasTopY,
  setFont,
  drawTextBlock,
  drawDivider,
  finishBoard,
  fitSingleLine,
  drawRoundedBox,
} from '../canvas.js';

/** 技能机务段分组卡片网格牌面烘焙 */

// ---------- 技能机务段 ----------

export function bakeSkillsBoard(resume, add) {
  const size = BOARD_SIZES.skills;
  const surface = createSurface(size, BOARD_PIXELS_PER_UNIT.skills);
  const { width, height } = size;
  const padX = 0.12;
  const left = -width / 2 + padX;
  const contentWidth = width - padX * 2;
  const top = height / 2 - 0.12;
  const groups = resume.skills ?? [];

  let cursor = top;
  const headingHeight = drawTextBlock(surface, {
    text: '技能机务段',
    x: left,
    top: cursor,
    fontSize: 0.14,
    maxWidth: contentWidth,
    lineHeight: 1.2,
    color: COLORS.text,
    outline: 0.04,
  });
  cursor -= headingHeight + 0.012;

  const subline = groups.length
    ? `按用途分组 · ${groups.length} 组 · 熟练度与使用年限`
    : '按用途分组 · 熟练度与使用年限';
  const sublineHeight = drawTextBlock(surface, {
    text: subline,
    x: left,
    top: cursor,
    fontSize: 0.05,
    maxWidth: contentWidth,
    lineHeight: 1.35,
    color: COLORS.muted,
  });
  cursor -= sublineHeight + 0.035;
  drawDivider(surface, { left, width: contentWidth, y: cursor });
  const bodyTop = cursor - 0.035;
  const bodyBottom = -height / 2 + 0.11;
  const bodyHeight = bodyTop - bodyBottom;

  if (!groups.length) {
    drawTextBlock(surface, {
      text: '暂无技能信息',
      x: left,
      top: bodyTop - 0.12,
      fontSize: 0.07,
      maxWidth: contentWidth,
      lineHeight: 1.35,
      color: COLORS.muted,
    });
    add(
      BOARD_KEY.skills,
      finishBoard(surface, boardFileForKey(BOARD_KEY.skills), 'skills'),
    );
    return;
  }

  const columns = groups.length === 1 ? 1 : 2;
  const rows = Math.ceil(groups.length / columns);
  const gapX = 0.12;
  const gapY = 0.08;
  const cellWidth = (contentWidth - gapX * (columns - 1)) / columns;
  const cellHeight = (bodyHeight - gapY * (rows - 1)) / rows;
  const cardPadX = 0.06;
  const cardPadY = 0.045;

  // 技能按 1~2 列卡片网格排布；条目过多时整体缩小字号，仍放不下则构建报错
  let chosen = null;
  for (let scale = 1; scale >= 0.68; scale -= 0.04) {
    const titleFont = 0.056 * scale;
    const itemFont = 0.048 * scale;
    const titleHeight = titleFont * 1.2;
    const itemRow = itemFont * 1.55;
    const maxItems = Math.max(...groups.map((group) => (group.items ?? []).length), 0);
    const needed = cardPadY * 2 + titleHeight + 0.012 * scale + maxItems * itemRow;
    if (needed <= cellHeight + 1e-6) {
      chosen = { scale, titleFont, itemFont, titleHeight, itemRow };
      break;
    }
  }

  if (!chosen) {
    throw new Error('[resume-bake] 技能组或技能条目过多，机务段展示牌放不下，请精简技能');
  }

  const { ctx } = surface;
  groups.forEach((group, groupIndex) => {
    const col = groupIndex % columns;
    const row = Math.floor(groupIndex / columns);
    const cellLeft = left + col * (cellWidth + gapX);
    const cellTop = bodyTop - row * (cellHeight + gapY);

    drawRoundedBox(surface, {
      left: cellLeft,
      top: cellTop,
      width: cellWidth,
      height: cellHeight,
      fill: 'rgba(208, 128, 64, 0.07)',
      stroke: COLORS.divider,
      radius: 0.035,
    });

    const titleTop = cellTop - cardPadY;
    drawTextBlock(surface, {
      text: group.group,
      x: cellLeft + cardPadX,
      top: titleTop,
      fontSize: chosen.titleFont,
      maxWidth: cellWidth - cardPadX * 2,
      lineHeight: 1.2,
      color: COLORS.label,
      outline: 0.015,
    });

    const titleBottom = titleTop - chosen.titleHeight - 0.012 * chosen.scale;
    (group.items ?? []).forEach((item, itemIndex) => {
      const rowCenter = titleBottom - itemIndex * chosen.itemRow - chosen.itemRow / 2;
      const metaText = [
        item.level,
        item.years !== null && item.years !== undefined ? `${item.years} 年` : '',
      ]
        .filter(Boolean)
        .join(' · ');
      const metaFont = chosen.itemFont * 0.84;
      setFont(surface, metaFont);
      const metaWidth = ctx.measureText(metaText).width / surface.ppu;
      const nameMaxWidth = cellWidth - cardPadX * 2 - (metaWidth ? metaWidth + 0.06 : 0);
      const nameFont = fitSingleLine(
        surface,
        item.name,
        nameMaxWidth,
        chosen.itemFont,
        chosen.itemFont * 0.78,
      );
      setFont(surface, nameFont);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = COLORS.body;
      ctx.fillText(
        item.name,
        toCanvasX(surface, cellLeft + cardPadX),
        toCanvasTopY(surface, rowCenter),
      );
      if (metaText) {
        setFont(surface, metaFont);
        ctx.textAlign = 'right';
        ctx.fillStyle = COLORS.dim;
        ctx.fillText(
          metaText,
          toCanvasX(surface, cellLeft + cellWidth - cardPadX),
          toCanvasTopY(surface, rowCenter),
        );
      }
    });
  });

  add(
    BOARD_KEY.skills,
    finishBoard(surface, boardFileForKey(BOARD_KEY.skills), 'skills'),
  );
}

